/**
 * What a scene's script can do: type into the real composer, and
 * answer as the terminal would, by pushing the conversation to the
 * page. Still (for the stills script), every wait is skipped; paused
 * (the site's play button), every wait holds.
 */
import { team_header, type QueueKind } from '@svarness/core';
import type { ThemeData } from '@svarness/view';
import { diff_lines } from '@svarness/view/diff';
import type { WireChange } from '@svarness/web/wire';
import { create_camera } from './camera.ts';
import { create_clock, timer } from './clock.ts';
import {
	create_conversation,
	type Conversation,
} from './conversation.ts';
import { demo_hash, type PageAction } from './fake-server.ts';
import { pace, stream_steps } from './pace.ts';
import type {
	Director,
	ReelChange,
	ReelCommand,
	ReelView,
	ReelWidget,
	Shape,
} from './types.ts';

const target_ms = 3000;

/** DOM readiness uses real time, even when a still skips the scene clock. */
export async function drawn<T extends Element>(
	selector: string,
	ready: (element: T) => boolean = () => true,
) {
	const deadline = Date.now() + target_ms;

	do {
		// A reply can contain several disclosures. Use its newest one.
		const found = [...document.querySelectorAll<T>(selector)].at(-1);

		if (found && ready(found)) return found;
		await timer(50);
	} while (Date.now() < deadline);

	throw new Error(`Reel target not found: ${selector}`);
}

/** Type, press Enter (Ctrl+Enter for the queue), and wait for the page's send action. */
function composer(sleep: Director['wait'], still: boolean) {
	let sent: (() => void) | undefined;

	async function send(text: string, ctrl = false) {
		const field = await drawn<HTMLTextAreaElement>(
			'.composer textarea',
		);

		for (
			let end = still ? text.length : 1;
			end <= text.length;
			end++
		) {
			field.value = text.slice(0, end);
			field.dispatchEvent(new Event('input', { bubbles: true }));
			await sleep(pace.key_ms);
		}

		const delivery = Promise.withResolvers<void>();

		const timeout = setTimeout(
			() => delivery.reject(new Error('Reel composer did not send')),
			target_ms,
		);

		sent = delivery.resolve;

		try {
			const key = { key: 'Enter', bubbles: true, ctrlKey: ctrl };

			field.dispatchEvent(new KeyboardEvent('keydown', key));
			await delivery.promise;
		} finally {
			clearTimeout(timeout);
			sent = undefined;
		}
	}

	return { send, delivered: () => sent?.() };
}

/** A change as the page sees it, its diff made the server's way. */
const wire_change = (
	change: ReelChange,
	status: WireChange['status'],
): WireChange => ({
	path: change.path,
	status,
	created: change.before === undefined,
	diff: diff_lines(change.before ?? '', change.after),
});

/** Streams `text` onto the reply's text or its thinking. */
async function stream(
	chat: Conversation,
	text: string,
	sleep: (ms: number) => Promise<void>,
	into: 'text' | 'thinking',
) {
	// The reply's text so far; editing it first makes the reply if needed.
	let start = '';

	chat.edit_reply((reply) => {
		start = into === 'text' ? reply.text : '';

		return reply;
	});

	// Reasoning reads as seconds of work, not the reel's quick stream.
	const begun = Date.now() - 2000 - text.length * 25;

	for (const step of stream_steps(text, pace.words_per_step)) {
		chat.edit_reply((reply) =>
			into === 'text'
				? { ...reply, text: start + step }
				: {
						...reply,
						thinking: { text: step, started_at: begun },
					},
		);
		await sleep(pace.step_ms);
	}

	if (into === 'thinking')
		chat.edit_reply((reply) => ({
			...reply,
			thinking: { text, started_at: begun, ms: Date.now() - begun },
		}));
}

/** Adds an applied change to the reply. */
async function add_change(chat: Conversation, change: ReelChange) {
	chat.edit_reply((reply) => {
		const changes = [
			...(reply.changes ?? []),
			wire_change(change, 'applied'),
		];

		return {
			...reply,
			changes,
			text: `${reply.text}\n\n::change(index=${changes.length - 1})\n\n`,
		};
	});
}

/** Adds a command to the reply and streams its output in. */
async function add_command(
	chat: Conversation,
	command: ReelCommand,
	sleep: (ms: number) => Promise<void>,
) {
	const started_at = Date.now();
	let index = 0;

	chat.edit_reply((reply) => {
		const commands = [
			...(reply.commands ?? []),
			{
				command: command.command,
				cwd: '~/project',
				status: 'running' as const,
				output: '',
				started_at,
			},
		];

		index = commands.length - 1;

		return {
			...reply,
			commands,
			text: `${reply.text}\n\n::command(index=${index})\n\n`,
		};
	});

	const lines = command.output.split('\n');

	for (let end = 1; end <= lines.length; end++) {
		const output = lines.slice(0, end).join('\n');

		chat.edit_reply((reply) => {
			const commands = [...(reply.commands ?? [])];

			commands[index] = { ...commands[index]!, output };

			return { ...reply, commands };
		});
		await sleep(260);
	}

	chat.edit_reply((reply) => {
		const commands = [...(reply.commands ?? [])];

		commands[index] = {
			...commands[index]!,
			status: (command.exit_code ?? 0) === 0 ? 'done' : 'failed',
			exit_code: command.exit_code ?? 0,
			ended_at: Date.now(),
		};

		return { ...reply, commands };
	});
}

/** The frame starts at zero height and reports its size once rendered. */
async function add_view(chat: Conversation, view: ReelView) {
	chat.edit_reply((reply) => {
		const views = [
			...(reply.views ?? []),
			{ ...view, hash: demo_hash },
		];

		return {
			...reply,
			views,
			text: `${reply.text}\n\n::view(index=${views.length - 1})\n\n`,
		};
	});
	await drawn(
		'.view-frame iframe',
		(frame) => frame.clientHeight > 0,
	);
}

/** Adds a live widget to the reply and to the page's widget list. */
function add_widget(
	chat: Conversation,
	id: number,
	widget: ReelWidget,
) {
	const record = {
		id,
		source: widget.source,
		args: widget.args,
		value: {
			text: widget.text ?? '',
			data: widget.data,
			status: 'ok' as const,
		},
		updated_at: Date.now(),
		live: true,
	};

	chat.edit_reply((reply) => ({
		...reply,
		widgets: [...(reply.widgets ?? []), record],
		text: `${reply.text}\n\n::widget(id=${id})\n\n`,
	}));
	chat.show({ widgets: [...chat.state.widgets, record] });

	return id;
}

/** Ends the reply, then sends what was queued, one at a time. */
async function finish_turn(
	chat: Conversation,
	sleep: (ms: number) => Promise<void>,
) {
	chat.show({ phase: 'idle' });

	for (const queued of chat.state.queue) {
		chat.show({ queue: chat.state.queue.slice(1) });
		chat.add({ role: 'user', text: queued.text });
		await sleep(500);
	}
}

/** A message sent during a reply joins the queue, as in the terminal. */
function add_to_queue(
	chat: Conversation,
	text: string,
	steer: boolean | undefined,
	id: number,
) {
	const kind: QueueKind = steer ? 'steer' : 'message';

	chat.show({
		queue: [...chat.state.queue, { id, text, kind, images: 0 }],
	});
}

export function create_director(
	theme: ThemeData,
	still: boolean,
	shape: Shape,
) {
	const chat = create_conversation(theme);
	const camera = create_camera(still);

	const { sleep, controls } = create_clock(still);

	const { send, delivered } = composer(sleep, still);
	let next_widget = 1;
	let next_queued = 1;

	/** The page sent a message: the terminal would add it and reply. */
	function on_action(action: PageAction) {
		if (action.action !== 'send' || !action.text) return;

		if (chat.state.phase === 'replying')
			add_to_queue(chat, action.text, action.steer, next_queued++);
		else {
			chat.add({ role: 'user', text: action.text });
			chat.show({ phase: 'replying' });
		}

		delivered();
	}

	const director: Director = {
		shape,
		ask: send,
		queue: (text, kind) => send(text, kind !== 'steer'),
		think: (text) => stream(chat, text, sleep, 'thinking'),
		reply: (text) => stream(chat, text, sleep, 'text'),
		change: (change) => add_change(chat, change),
		run: (command) => add_command(chat, command, sleep),

		view: (view) => add_view(chat, view),
		agents: (agents) => chat.show({ agents }),

		result(name, body) {
			const id = `m${chat.state.messages.length}`;
			const from = `agent ${JSON.stringify(name)}`;
			const text = `${team_header(id, 'result', from)}\n${body}`;

			chat.add({
				role: 'user',
				text,
				delivery: [{ length: text.length, commands: 0, team: true }],
			});
		},

		widget: (widget) => add_widget(chat, next_widget++, widget),

		async pin(id) {
			chat.show({
				widgets: chat.state.widgets.map((widget) =>
					widget.id === id ? { ...widget, pinned: true } : widget,
				),
			});
			await sleep(camera.move_ms);
		},

		finish: () => finish_turn(chat, sleep),

		async click(selector) {
			const target = await drawn<HTMLElement>(selector);

			target.click();
			await sleep(300);
		},

		title: (text) => camera.title(text),

		async look(selector, zoom) {
			camera.look(selector ? await drawn(selector) : null, zoom);
			await sleep(camera.move_ms);
		},

		wait: sleep,

		clear() {
			camera.look(null);
			camera.title(null);
			next_widget = 1;
			chat.reset();
		},
	};

	return {
		director,
		controls,
		on_action,
		start: () => chat.reset(),
	};
}
