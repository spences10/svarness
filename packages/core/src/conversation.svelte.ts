import type {
	ChangeRequest,
	CheckResult,
	ChatMessage,
	ChatModel,
	Checker,
	ContextStore,
	FileChange,
	Mode,
	WorkspaceWriter,
} from './contracts';

type Decision =
	| { approve: true; after?: string }
	| { approve: false };

export type ConversationOptions = {
	model: ChatModel;
	writer?: WorkspaceWriter;
	checker?: Checker;
	mode?: Mode;
	// Read at the end of each turn, so it can follow a setting.
	check?: () => readonly string[] | undefined;
	// Read at the start of each turn, so it can follow a setting.
	context?: () => ContextStore | undefined;
};

const error_text = (error: unknown) =>
	error instanceof Error ? error.message : String(error);

const verb_of = (change: FileChange) =>
	change.status === 'applied'
		? change.before === null
			? 'Created'
			: 'Edited'
		: change.status === 'declined'
			? 'Declined change to'
			: change.status === 'reverted'
				? 'Reverted change to'
				: 'Failed to change';
const change_note = (change: FileChange) =>
	`${verb_of(change)} \`${change.path}\`.`;
const check_note = (check: CheckResult) =>
	`Check \`${check.command}\`: ${check.exitCode === null ? 'no exit code' : `exit code ${check.exitCode}`}.`;

// Where a reply shows its edits and check. The conversation appends one at the
// moment the change or the check result is recorded; the model never writes
// them. A marker only counts when the message has that change (or a check), so
// a marker the model writes itself renders as nothing. Each counts once.
export const change_marker = (index: number) =>
	`\n\n::change(index=${index})\n\n`;
export const CHECK_MARKER = '\n\n::check\n\n';
const MARKER = /^::(?:change\(index=(\d+)\)|(check))[ \t]*$/m;

// The assistant text plus a plain record of its file changes and check, so a
// saved or replayed transcript still says what happened to the workspace. The
// markers become their one-line note in place; a change or check with no
// marker gets its note at the end.
export function transcript_text({
	role,
	text,
	changes,
	check,
}: ChatMessage) {
	if (role !== 'assistant') return text;
	const noted = new Set<number>();
	let checked = false;
	let body = text;
	const parts = text.split(MARKER);
	if (parts.length > 1) {
		const pieces: string[] = [];
		const add = (piece: string) => piece && pieces.push(piece);
		// split() yields [text, index, check, text, index, check, ...].
		for (let i = 0; i < parts.length; i += 3) {
			add(parts[i].replace(/^(?:[ \t]*\n)+|(?:\n[ \t]*)+$/g, ''));
			if (i + 1 >= parts.length) break;
			const index = parts[i + 1];
			if (index !== undefined) {
				const change = changes?.[Number(index)];
				if (change && !noted.has(Number(index))) {
					noted.add(Number(index));
					add(`_${change_note(change)}_`);
				}
			} else if (check && !checked) {
				checked = true;
				add(`_${check_note(check)}_`);
			}
		}
		body = pieces.join('\n\n');
	}
	const notes: string[] = [];
	changes?.forEach((change, i) => {
		if (!noted.has(i)) notes.push(change_note(change));
	});
	if (check && !checked) notes.push(check_note(check));
	if (!notes.length) return body;
	return [body, notes.map((note) => `_${note}_`).join('\n')]
		.filter(Boolean)
		.join('\n\n');
}

// The inverse for a restored message: its notes become markers again, so the
// diffs and check reappear where they happened. A note that is gone gets its
// marker at the end.
function anchored(message: ChatMessage): ChatMessage {
	const { role, text, changes, check } = message;
	if (role !== 'assistant' || (!changes?.length && !check))
		return { role, text };
	const lines = text.split('\n');
	let from = 0;
	const place = (note: string, marker: string) => {
		const at = lines.indexOf(`_${note}_`, from);
		if (at < 0) return lines.push('', marker.trim(), '');
		lines[at] = marker.trim();
		from = at + 1;
	};
	changes?.forEach((change, i) =>
		place(change_note(change), change_marker(i)),
	);
	if (check) place(check_note(check), CHECK_MARKER);
	return {
		role,
		text: lines.join('\n'),
		changes: changes?.map((c) => ({ ...c })),
		check: check && { ...check },
	};
}

export type Turn = {
	// 0-based ordinal of the user message among user messages.
	index: number;
	user_text: string;
	// Index of the user message in `messages`.
	at_message: number;
	changes_applied: number;
	files: string[];
};

export type RevertSummary = {
	reverted: number;
	// Paths whose file changed since; left as they are.
	stale: string[];
	failed: string[];
};

export class Conversation {
	messages = $state<ChatMessage[]>([]);
	phase = $state<'idle' | 'replying' | 'checking' | 'reverting'>(
		'idle',
	);
	// Name of the workspace tool currently running, if any.
	activity = $state<string>();
	error = $state<string>();
	mode = $state<Mode>('auto');
	// The change waiting for approve()/decline() in ask mode.
	pending = $derived(
		this.messages
			.at(-1)
			?.changes?.find((c) => c.status === 'pending'),
	);
	// One entry per user message, with what its replies changed and kept.
	turns = $derived.by(() => {
		const turns: Turn[] = [];
		this.messages.forEach((message, at_message) => {
			if (message.role === 'user')
				return turns.push({
					index: turns.length,
					user_text: message.text,
					at_message,
					changes_applied: 0,
					files: [],
				});
			const turn = turns.at(-1);
			for (const change of message.changes ?? []) {
				if (!turn || change.status !== 'applied') continue;
				turn.changes_applied++;
				if (!turn.files.includes(change.path))
					turn.files.push(change.path);
			}
		});
		return turns;
	});
	readonly can_write: boolean;
	readonly can_check: boolean;

	#model: ChatModel;
	#writer?: WorkspaceWriter;
	#checker?: Checker;
	#check: () => readonly string[] | undefined;
	#context: () => ContextStore | undefined;
	#turn?: AbortController;
	#decide?: (decision: Decision) => void;
	#disposed = false;

	constructor(options: ConversationOptions) {
		this.#model = options.model;
		this.#writer = options.writer;
		this.#checker = options.checker;
		this.mode = options.mode ?? 'auto';
		this.#check = options.check ?? (() => undefined);
		this.#context = options.context ?? (() => undefined);
		this.can_write = !!options.writer;
		this.can_check = !!options.checker;
	}

	async send(input: string) {
		const text = input.trim();
		if (this.#disposed || this.phase !== 'idle' || !text) return;
		const history: ChatMessage[] = $state.snapshot(this.messages);
		const user: ChatMessage = { role: 'user', text };
		this.error = undefined;
		this.messages.push(user, { role: 'assistant', text: '' });
		const reply = this.messages.at(-1)!;
		const context = this.#context();
		const turn = (this.#turn = new AbortController());
		const { signal } = turn;
		const live = () => this.#turn === turn && !this.#disposed;
		this.phase = 'replying';
		try {
			await this.#model.reply({
				messages: [...history, user].map((message) => ({
					role: message.role,
					text: transcript_text(message),
				})),
				signal,
				context,
				on_event: (event) => {
					if (!live()) return;
					if (event.type === 'text') reply.text += event.delta;
					else if (event.type === 'tool_start')
						this.activity = event.name;
					else {
						// Assign then read back: `??=` would return the raw object, not the proxy.
						reply.telemetry ??= { requests: [], tools: [] };
						const telemetry = reply.telemetry;
						if (event.type === 'request') {
							const { type: _, ...record } = event;
							telemetry.requests.push(record);
						} else {
							const { type: _, ...record } = event;
							telemetry.tools.push(record);
						}
					}
				},
				on_change: this.#writer
					? (request) => this.#change(reply, request, signal)
					: undefined,
			});
		} catch (error) {
			if (!live()) return;
			if (signal.aborted)
				reply.text += reply.text ? '\n\n_Stopped._' : '_Stopped._';
			else if (!reply.text && !reply.changes?.length) {
				// Nothing happened: drop the turn so the draft can be retried.
				this.messages.splice(-2, 2);
				this.error = error_text(error);
				return this.#settle(turn);
			} else this.error = error_text(error);
		}
		if (!live()) return;
		this.activity = undefined;
		const applied = reply.changes?.some(
			(c) => c.status === 'applied',
		);
		const check = this.#check();
		if (
			applied &&
			check?.length &&
			this.#checker &&
			!signal.aborted
		) {
			this.phase = 'checking';
			try {
				const result = await this.#checker(check, signal);
				if (live()) {
					reply.check = result;
					reply.text += CHECK_MARKER;
				}
			} catch (error) {
				if (live() && !signal.aborted) {
					reply.check = {
						command: check.join(' '),
						exitCode: null,
						output: error_text(error),
					};
					reply.text += CHECK_MARKER;
				}
			}
		}
		this.#settle(turn);
	}

	#settle(turn: AbortController) {
		if (this.#turn !== turn) return;
		this.#turn = undefined;
		this.activity = undefined;
		this.phase = 'idle';
	}

	async #change(
		reply: ChatMessage,
		request: ChangeRequest,
		signal: AbortSignal,
	): Promise<string> {
		const writer = this.#writer!;
		const { path } = request;
		let before: string | null;
		try {
			before = await writer.snapshot(path, signal);
		} catch (error) {
			return `Cannot change ${path}: ${error_text(error)}`;
		}
		let after: string;
		if ('contents' in request) after = request.contents;
		else {
			if (before === null)
				return `${path} does not exist. Use write_file to create it.`;
			const count = request.old_text
				? before.split(request.old_text).length - 1
				: 0;
			if (count !== 1)
				return count
					? `old_text matches ${count} places in ${path}; include more surrounding text.`
					: `old_text was not found in ${path}. Read the file and copy the text exactly.`;
			after = before.replace(
				request.old_text,
				() => request.new_text,
			);
		}
		if (after === before)
			return `No change: ${path} already has that content.`;
		signal.throwIfAborted();

		// Assign then read back: `??=` would return the raw array, not the proxy.
		reply.changes ??= [];
		reply.changes.push({
			path,
			before,
			after,
			status: this.mode === 'ask' ? 'pending' : 'applying',
		});
		const change: FileChange = reply.changes.at(-1)!;
		reply.text += change_marker(reply.changes.length - 1);
		let amended = false;
		if (change.status === 'pending') {
			const decision = await new Promise<Decision>((resolve) => {
				this.#decide = resolve;
				signal.addEventListener('abort', () =>
					resolve({ approve: false }),
				);
			});
			this.#decide = undefined;
			if (!decision.approve) {
				change.status = 'declined';
				signal.throwIfAborted();
				return `The user declined the change to ${path}. Nothing was written. Ask what they want instead of retrying the same change.`;
			}
			if (decision.after !== undefined && decision.after !== after) {
				change.after = decision.after;
				amended = true;
			}
			change.status = 'applying';
		}
		try {
			const outcome = await writer.write(
				path,
				before,
				change.after,
				signal,
			);
			change.status = outcome;
			if (outcome === 'stale')
				return `${path} changed on disk before the write. Nothing was written; read it again.`;
		} catch (error) {
			change.status = 'failed';
			change.error = error_text(error);
			return `Writing ${path} failed: ${change.error}`;
		}
		return (
			(before === null ? `Created ${path}.` : `Updated ${path}.`) +
			(amended
				? ' The user amended the contents before applying; read the file for the final text.'
				: '')
		);
	}

	approve(after?: string) {
		this.#decide?.({ approve: true, after });
	}

	// Approve the pending change and stop asking for the rest of the session.
	approve_all(after?: string) {
		this.mode = 'auto';
		this.approve(after);
	}

	decline() {
		this.#decide?.({ approve: false });
	}

	toggle_mode() {
		this.mode = this.mode === 'auto' ? 'ask' : 'auto';
	}

	// Abort the reply in progress, declining any pending change.
	stop() {
		this.#turn?.abort();
	}

	// Undo the applied changes of the latest turn that has any. The text stays;
	// the next transcript tells the model they were reverted.
	async undo(): Promise<RevertSummary> {
		this.#require_idle('undoing');
		const turn = this.turns.findLast((t) => t.changes_applied);
		return turn
			? this.#revert_from(turn.at_message)
			: { reverted: 0, stale: [], failed: [] };
	}

	// Drop turn `turn_index` and everything after it, optionally reverting
	// their file changes first. Returns the dropped message to edit again.
	async rewind(
		turn_index: number,
		{ files }: { files: boolean },
	): Promise<{ draft: string; summary: RevertSummary }> {
		this.#require_idle('rewinding');
		const turn = this.turns[turn_index];
		if (!turn) throw new Error(`No turn ${turn_index} to rewind to.`);
		const summary = files
			? await this.#revert_from(turn.at_message)
			: { reverted: 0, stale: [], failed: [] };
		if (this.#disposed) return { draft: turn.user_text, summary };
		this.error = undefined;
		this.messages.splice(turn.at_message);
		return { draft: turn.user_text, summary };
	}

	#require_idle(doing: string) {
		if (this.phase !== 'idle')
			throw new Error(`Finish the current turn before ${doing}.`);
	}

	// Newest change first, across turns, so each file passes back through the
	// states it was in. A file that changed since is skipped, not overwritten.
	async #revert_from(at_message: number): Promise<RevertSummary> {
		const summary: RevertSummary = {
			reverted: 0,
			stale: [],
			failed: [],
		};
		const applied = this.messages
			.slice(at_message)
			.flatMap((m) => m.changes ?? [])
			.filter((c) => c.status === 'applied')
			.reverse();
		if (!applied.length) return summary;
		const writer = this.#writer;
		if (!writer) throw new Error('This session cannot write files.');
		const turn = (this.#turn = new AbortController());
		this.phase = 'reverting';
		try {
			for (const change of applied) {
				const outcome = await this.#revert(
					writer,
					change,
					turn.signal,
				);
				if (outcome === 'reverted') summary.reverted++;
				else summary[outcome].push(change.path);
			}
		} finally {
			this.#settle(turn);
		}
		return summary;
	}

	async #revert(
		writer: WorkspaceWriter,
		change: FileChange,
		signal: AbortSignal,
	): Promise<'reverted' | 'stale' | 'failed'> {
		// Without the saved text there is nothing safe to put back.
		if (change.omitted) return 'failed';
		try {
			const outcome =
				change.before === null
					? await writer.remove(change.path, change.after, signal)
					: await writer.write(
							change.path,
							change.after,
							change.before,
							signal,
						);
			if (outcome === 'stale') return 'stale';
			change.status = 'reverted';
			return 'reverted';
		} catch {
			return 'failed';
		}
	}

	restore(messages: readonly ChatMessage[]) {
		if (this.phase !== 'idle')
			throw new Error(
				'Finish the current turn before changing sessions.',
			);
		this.error = undefined;
		this.messages = messages.map(anchored);
	}

	dispose() {
		this.#disposed = true;
		this.#turn?.abort();
	}
}
