import type {
	ChangeRequest,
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

// The assistant text plus a plain record of its file changes and check, so a
// saved or replayed transcript still says what happened to the workspace.
export function transcript_text({
	role,
	text,
	changes,
	check,
}: ChatMessage) {
	if (role !== 'assistant') return text;
	const notes: string[] = [];
	for (const change of changes ?? []) {
		const verb =
			change.status === 'applied'
				? change.before === null
					? 'Created'
					: 'Edited'
				: change.status === 'declined'
					? 'Declined change to'
					: 'Failed to change';
		notes.push(`${verb} \`${change.path}\`.`);
	}
	if (check)
		notes.push(
			`Check \`${check.command}\`: ${check.exitCode === null ? 'no exit code' : `exit code ${check.exitCode}`}.`,
		);
	if (!notes.length) return text;
	return [text, notes.map((note) => `_${note}_`).join('\n')]
		.filter(Boolean)
		.join('\n\n');
}

export class Conversation {
	messages = $state<ChatMessage[]>([]);
	phase = $state<'idle' | 'replying' | 'checking'>('idle');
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
				if (live()) reply.check = result;
			} catch (error) {
				if (live() && !signal.aborted)
					reply.check = {
						command: check.join(' '),
						exitCode: null,
						output: error_text(error),
					};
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

	restore(messages: readonly ChatMessage[]) {
		if (this.phase !== 'idle')
			throw new Error(
				'Finish the current turn before changing sessions.',
			);
		this.error = undefined;
		this.messages = messages.map((m) => ({
			role: m.role,
			text: m.text,
		}));
	}

	dispose() {
		this.#disposed = true;
		this.#turn?.abort();
	}
}
