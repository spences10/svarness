import type { open_context } from '@svarness/context';
import {
	composer_command,
	transcript_text,
	type Conversation,
} from '@svarness/core';
import type {
	ChatMessage,
	PinnedWidget,
	Telemetry,
} from '@svarness/domain';
import type { open_history } from '@svarness/history';
import type { create_workspace_tools } from '@svarness/local';
import type { open_observability } from '@svarness/observability';
import type { open_telemetry } from '@svarness/telemetry';
import { randomUUID } from 'node:crypto';
import { untrack } from 'svelte';
import { usage_services } from './agent/usage.ts';
import { bind_side_requests } from './naming.ts';
import type { AppServices } from './services.ts';
import { session_context } from './session-context.ts';
import { observability_services } from './session-trace.ts';
import type { SessionModel } from './settings/session-model.svelte.ts';
import { copy_text, open_url, read_clipboard } from './system.ts';

export type SessionStores = {
	transaction: <T>(write: () => T) => T;
	session_model?: SessionModel;
	history: ReturnType<typeof open_history>;
	telemetry: ReturnType<typeof open_telemetry>;
	context: ReturnType<typeof open_context>;
	// What tool calls and requests did. Absent: not recorded.
	observability?: ReturnType<typeof open_observability>;
	// Whether to name a session from its first exchange; absent: never.
	auto_name?: () => boolean;
};

// Telemetry is keyed by this, not by a history row: the 0-based turn a
// message belongs to is the count of user messages up to it, minus one.
const turn_ordinal = (
	messages: readonly ChatMessage[],
	index: number,
) =>
	Math.max(
		0,
		messages.slice(0, index + 1).filter((m) => m.role === 'user')
			.length - 1,
	);

// The telemetry of each turn, merged across its replies.
function turn_telemetry(messages: readonly ChatMessage[]) {
	const turns = new Map<number, Required<Telemetry>>();
	messages.forEach((message, index) => {
		if (message.role !== 'assistant' || !message.telemetry) return;
		const turn = turn_ordinal(messages, index);

		const merged = turns.get(turn) ?? {
			requests: [],
			tools: [],
			commands: [],
		};

		merged.requests.push(...message.telemetry.requests);
		merged.tools.push(...message.telemetry.tools);
		merged.commands.push(...(message.telemetry.commands ?? []));
		turns.set(turn, merged);
	});

	return turns;
}

// Writes a save's telemetry: the turns a rewritten suffix invalidated are
// forgotten, then every turn is recorded again.
export function save_telemetry(
	telemetry: ReturnType<typeof open_telemetry>,
	workspace: string,
	id: string,
	before: readonly ChatMessage[],
	after: readonly ChatMessage[],
) {
	let same = 0;

	while (
		same < before.length &&
		same < after.length &&
		before[same].role === after[same].role &&
		before[same].text === after[same].text
	)
		same++;

	if (same < before.length)
		telemetry.forget(
			workspace,
			id,
			Math.min(
				turn_ordinal(before, same),
				same < after.length ? turn_ordinal(after, same) : Infinity,
			),
		);

	for (const [turn, merged] of turn_telemetry(after))
		telemetry.record(workspace, id, turn, merged);
}

// What is saved of the conversation, as plain data.
export function snapshot_messages(
	chat: Conversation,
	closing = false,
): ChatMessage[] {
	const messages = closing
		? interrupted_messages(chat)
		: chat.messages;

	const context = session_context(chat, messages);

	return messages.map((message) => ({
		...context(message),
		role: message.role,
		// A user message's commands are kept apart from its text.
		text:
			message.role === 'user'
				? message.text
				: transcript_text(message),
		changes: $state.snapshot(message.changes),
		check: $state.snapshot(message.check),
		// A widget's value changes on its own; saving waits for a turn to
		// end, a session switch or exit, not every update.
		widgets: untrack(() => $state.snapshot(message.widgets)),
		views: $state.snapshot(message.views),
		commands: $state.snapshot(message.commands),
		delivery: $state.snapshot(message.delivery),
		telemetry: $state.snapshot(message.telemetry),
		images: $state.snapshot(message.images),
		thinking: $state.snapshot(message.thinking),
		compaction: $state.snapshot(message.compaction),
	}));
}

type Desktop = Pick<
	AppServices,
	'open_url' | 'copy_text' | 'read_clipboard'
>;

// The services that run a tool or open something outside the app.
function tool_services(
	tools: Pick<
		Awaited<ReturnType<typeof create_workspace_tools>>,
		'list_files' | 'read'
	>,
	desktop: Desktop,
	signal: AbortSignal,
): Desktop & Pick<AppServices, 'list_files' | 'read_file'> {
	const until_closed = (request?: AbortSignal) =>
		request ? AbortSignal.any([signal, request]) : signal;

	return {
		list_files: (dir, request) =>
			tools.list_files(dir, until_closed(request)),
		read_file: (path, request) =>
			tools.read(path, until_closed(request)),
		...desktop,
	};
}

// Saves a conversation-only fork of session `id` before turn `turn_index`
// and returns its new id and that turn's text and images as a draft.
function fork_session(
	chat: Conversation,
	history: SessionStores['history'],
	workspace: string,
	id: string,
	turn_index: number,
	flush: () => void,
) {
	chat.require_idle('changing sessions');
	const turn = chat.turns[turn_index];

	if (!turn) throw new Error(`No turn ${turn_index} to branch from.`);
	flush();
	const next = randomUUID();

	history.branch(
		workspace,
		id,
		turn_index,
		next,
		snapshot_messages(chat).slice(0, turn.at_message),
	);

	return {
		id: next,
		draft: turn.user_text,
		images: $state.snapshot(turn.user_images),
	};
}

function saved_transcript(
	history: SessionStores['history'],
	workspace: string,
	id: string,
) {
	const messages = history.load(workspace, id);

	if (!messages)
		throw new Error(
			'Session no longer available for this workspace.',
		);

	return messages;
}

function session_identity(
	{ history, session_model }: SessionStores,
	workspace: string,
) {
	const initial_id = randomUUID();
	let id = $state<string>(initial_id);
	let lifetime = new AbortController();
	session_model?.enter(history, workspace, initial_id);
	const agent = $derived(history.saved_agent(workspace, id));

	return {
		services: {
			workspace,
			current_session: () => id,
			session_signal: () => lifetime.signal,
			agent_parent: () => agent?.parent,
			saved_agent_name: () => agent?.name,
		},
		enter(next: string, resume: boolean) {
			session_model?.enter(history, workspace, next, resume);
			id = next;
			const previous = lifetime;
			lifetime = new AbortController();
			previous.abort();
		},
		dispose: () => lifetime.abort(),
	};
}

// A reply and several commands can be interrupted by the same quit.
function interrupted_messages(chat: Conversation) {
	const active =
		chat.phase === 'replying' ? chat.messages.at(-1) : undefined;

	return chat.closing_messages.map((message) =>
		message === active ||
		composer_command(message)?.status === 'running'
			? interrupted_reply(message)
			: message,
	);
}

function interrupted_reply(reply: ChatMessage): ChatMessage {
	const commands = reply.commands?.map((run) =>
		run.status === 'running'
			? { ...run, status: 'stopped' as const, exit_code: null }
			: run,
	);

	if (reply.role === 'user') return { ...reply, commands };

	return {
		...reply,
		commands,
		text: [reply.text, '_Stopped._'].filter(Boolean).join('\n\n'),
	};
}

// Only the last successful snapshot counts for deduplication. If a write
// fails, the next save (including quit) retries the whole outstanding change.
function session_writer(
	chat: Conversation,
	{ transaction, history, telemetry, session_model }: SessionStores,
	workspace: string,
	current: () => string,
) {
	let saved = '';
	let saved_messages: ChatMessage[] = [];
	let saved_pins = '[]';
	let error = $state<string>();
	const hooks: (() => void)[] = [];

	function write(closing: boolean) {
		const messages = snapshot_messages(chat, closing);

		if (!messages.length) return;
		const id = current();
		const key = JSON.stringify(messages);
		const pinned = chat.pins();
		const pins = JSON.stringify(pinned);

		const changed = key !== saved;

		if (!changed && pins === saved_pins) return;

		const mark_model_saved = transaction(() => {
			let mark_saved;

			if (changed) {
				history.save(workspace, id, messages);
				mark_saved = session_model?.write_pending();
				save_telemetry(
					telemetry,
					workspace,
					id,
					saved_messages,
					messages,
				);
			}

			if (pins !== saved_pins)
				history.save_pins(workspace, id, pinned);

			return mark_saved;
		});

		mark_model_saved?.();
		saved_pins = pins;

		if (changed) {
			saved = key;
			saved_messages = messages;
			hooks.forEach((hook) => hook());
		}
	}

	return {
		flush: (closing = false) => {
			if (
				!closing &&
				chat.phase !== 'idle' &&
				chat.phase !== 'checking'
			)
				return;

			try {
				write(closing);
				error = undefined;
			} catch (cause) {
				const reason =
					cause instanceof Error ? cause.message : String(cause);

				const message = `Session save failed: ${reason}`;
				error = message;
				throw new Error(message, { cause });
			}
		},
		restored: () => {
			saved_messages = snapshot_messages(chat);
			saved = JSON.stringify(saved_messages);
			saved_pins = JSON.stringify(chat.pins());
		},
		save_error: () => error,
		on_saved: (hook: () => void) => void hooks.push(hook),
	};
}

// Hydration is not a turn: it cannot re-run a tool or restore a pending approval.
export function bind_session_services(
	chat: Conversation,
	stores: SessionStores,
	workspace: string,
	tools: Pick<
		Awaited<ReturnType<typeof create_workspace_tools>>,
		'list_files' | 'codemode' | 'read'
	>,
	// Opens URLs and accesses the desktop clipboard; tests pass stubs.
	desktop: Desktop = { open_url, copy_text, read_clipboard },
) {
	const { history, telemetry, session_model } = stores;
	const controller = new AbortController();
	const identity = session_identity(stores, workspace);
	const current = identity.services.current_session;

	const { flush, restored, save_error, on_saved } = session_writer(
		chat,
		stores,
		workspace,
		current,
	);

	// What the composer shows; follows every change of the title.
	let name = $state('');

	const show_name = () =>
		(name = history.title(workspace, current())?.title ?? '');

	const { namer, stop_recording } = bind_side_requests({
		chat,
		telemetry,
		history,
		workspace,
		current,
		enabled: () => stores.auto_name?.() ?? false,
		on_named: show_name,
	});

	// Save the reply while extensions report on changed files, then save
	// any report when idle. Streaming deltas never reach the writer.
	const stop_saving = $effect.root(() => {
		$effect(() => {
			try {
				flush();
			} catch {
				// The terminal shows save_error until a write succeeds.
				return;
			}

			if (chat.phase !== 'idle') return;
			show_name();
			namer.consider(chat.messages);
		});
	});

	function switch_to(
		next: string,
		messages: readonly ChatMessage[],
		pins: readonly PinnedWidget[] = [],
		resume = true,
	) {
		chat.require_idle('changing sessions');
		flush();
		namer.cancel();
		chat.restore(messages, pins);
		identity.enter(next, resume);
		show_name();

		if (messages.length) namer.skip(next);
		restored();
	}

	const services: AppServices = {
		list_sessions(query) {
			flush();

			return history.list(workspace, query);
		},
		resume_session(selected) {
			flush();
			switch_to(
				selected,
				saved_transcript(history, workspace, selected),
				history.load_pins(workspace, selected),
			);
		},
		new_session: () => switch_to(randomUUID(), [], [], false),
		...identity.services,
		session_name: () => name,
		save_error,
		flush_session: flush,
		context_breakdown: () => chat.context_breakdown(),
		session_title: () => history.title(workspace, current()),
		rename_session(title) {
			const stored = history.set_title(
				workspace,
				current(),
				title,
				'manual',
			);

			session_model?.persist();
			show_name();

			return stored;
		},
		branch_session(turn_index) {
			const { id: next, ...draft } = fork_session(
				chat,
				history,
				workspace,
				current(),
				turn_index,
				flush,
			);

			switch_to(next, history.load(workspace, next) ?? []);

			return draft;
		},
		...tool_services(tools, desktop, controller.signal),
		...observability_services(stores.observability, current),
		...usage_services(stores, workspace, current, flush),
	};

	return {
		services,
		on_saved,
		// The sidecar for the current session; it changes on /new and resume.
		context: () => stores.context.store(workspace, current()),
		dispose() {
			identity.dispose();
			stop_saving();
			stop_recording();
			namer.cancel();
			controller.abort();
			flush(true);
		},
	};
}
