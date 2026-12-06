import type {
	ChangeRequest,
	ChatMessage,
	ChatModel,
	Checker,
	CommandRequest,
	CommandRunner,
	ContextStore,
	FileChange,
	ImageAttachment,
	Mode,
	ReplyEvent,
	ReviewRules,
	ViewPort,
	ViewRunner,
	PinnedWidget,
	WidgetPort,
	WidgetRecord,
	WidgetSource,
	WidgetSourceInfo,
	WorkspaceWriter,
} from './contracts';
import {
	review_reason,
	run_command,
	type Decision,
} from './command-run';
import { revert_change, run_change } from './change-run';
import { check_marker, widget_marker } from './markers';
import { MessageQueue, type QueueKind } from './queue.svelte';
import { anchored, args_text, transcript_text } from './transcript';
import { create_view } from './view-run';
import { Widget } from './widget.svelte';

export {
	change_marker,
	check_marker,
	view_marker,
	widget_marker,
} from './markers';

export { max_views } from './view-run';

export { transcript_text } from './transcript';

const error_text = (error: unknown) =>
	error instanceof Error ? error.message : String(error);

export type ConversationOptions = {
	model: ChatModel;
	writer?: WorkspaceWriter;
	checker?: Checker;
	mode?: Mode;
	// Read at the end of each turn, so it can follow a setting.
	check?: () => readonly string[] | undefined;
	// Read at the start of each turn, so it can follow a setting.
	context?: () => ContextStore | undefined;
	// Live sources a widget can watch. The array is read each time, so the
	// app may add a source after the conversation exists.
	sources?: WidgetSource[];
	// Runs view scripts. Absent: the model cannot build views.
	views?: ViewRunner;
	// Read at the start of each turn, so it can follow a setting.
	rules?: () => ReviewRules;
	// Runs shell commands. Absent: the model cannot run commands.
	shell?: CommandRunner;
};

export type Turn = {
	// 0-based ordinal of the user message among user messages.
	index: number;
	user_text: string;
	user_images: ImageAttachment[];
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
	// The command waiting for approve()/decline().
	pending_command = $derived(
		this.messages
			.at(-1)
			?.commands?.find((c) => c.status === 'pending'),
	);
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
					user_images: message.images ?? [],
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
	// Live widgets of this session, newest last.
	widgets = $state.raw<Widget[]>([]);
	// What the user sent while a turn ran; it goes out when the turn ends.
	readonly queue = new MessageQueue();
	// Runs a queued slash command when its turn comes. Set by the app.
	run_queued_command?: (text: string) => Promise<unknown> | void;
	readonly can_write: boolean;
	readonly can_check: boolean;
	readonly can_run: boolean;

	#model: ChatModel;
	#writer?: WorkspaceWriter;
	#checker?: Checker;
	#check: () => readonly string[] | undefined;
	#context: () => ContextStore | undefined;
	#rules: () => ReviewRules | undefined;
	#turn?: AbortController;
	#decide?: (decision: Decision) => void;
	#disposed = false;
	#draining = false;
	#sources: WidgetSource[];
	#views?: ViewRunner;
	#shell?: CommandRunner;
	#next_widget = 1;
	// The reply record of each widget a reply started.
	#records = new Map<number, WidgetRecord>();
	// The reply a widget pinned now would belong to.
	#reply?: ChatMessage;

	constructor(options: ConversationOptions) {
		this.#model = options.model;
		this.#writer = options.writer;
		this.#checker = options.checker;
		this.mode = options.mode ?? 'auto';
		this.#check = options.check ?? (() => undefined);
		this.#context = options.context ?? (() => undefined);
		this.#rules = options.rules ?? (() => undefined);
		this.#sources = options.sources ?? [];
		this.#views = options.views;
		this.#shell = options.shell;
		this.can_write = !!options.writer;
		this.can_check = !!options.checker;
		this.can_run = !!options.shell;
	}

	async send(input: string, images?: readonly ImageAttachment[]) {
		const text = input.trim();

		if (this.#disposed || this.phase !== 'idle' || !text) return;
		const history: ChatMessage[] = $state.snapshot(this.messages);
		const user: ChatMessage = { role: 'user', text };

		if (images?.length) user.images = images.map((i) => ({ ...i }));
		this.error = undefined;
		this.messages.push(user, {
			role: 'assistant',
			text: '',
			thinking: { text: '', started_at: Date.now() },
		});
		let reply = this.messages.at(-1)!;
		this.#reply = reply;
		const replies = [reply];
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
					...(message.images?.length && { images: message.images }),
				})),
				signal,
				context,
				on_event: (event) => {
					if (live()) this.#on_event(reply, event);
				},
				rules: this.#rules(),
				// A steering message starts a new reply after it.
				steer: () => {
					const user = live() && this.#steering(reply);

					if (!user) return [];
					replies.push((reply = this.#reply!));

					return [user];
				},
				...this.#ports(() => reply, live, signal),
			});
		} catch (error) {
			if (!live()) return;

			if (signal.aborted)
				reply.text += reply.text ? '\n\n_Stopped._' : '_Stopped._';
			else if (
				replies.length === 1 &&
				!reply.text &&
				!reply.changes?.length &&
				!reply.commands?.length &&
				!reply.views?.length
			) {
				// Nothing happened: drop the turn so the draft can be retried.
				this.messages.splice(-2, 2);
				this.#prune();
				this.error = error_text(error);

				return this.#settle(turn);
			} else this.error = error_text(error);
		}

		if (!live()) return;
		this.activity = undefined;

		const applied = replies.some((r) =>
			r.changes?.some((c) => c.status === 'applied'),
		);

		if (applied && !signal.aborted)
			await this.#run_check(reply, signal, live);
		this.#settle(turn);
	}

	// The check the user set, after a turn that applied changes.
	async #run_check(
		reply: ChatMessage,
		signal: AbortSignal,
		live: () => boolean,
	) {
		const check = this.#check();

		if (!check?.length || !this.#checker) return;
		this.phase = 'checking';

		try {
			const result = await this.#checker(check, signal);

			if (live()) {
				reply.check = result;
				reply.text += check_marker;
			}
		} catch (error) {
			if (live() && !signal.aborted) {
				reply.check = {
					command: check.join(' '),
					exitCode: null,
					output: error_text(error),
				};
				reply.text += check_marker;
			}
		}
	}

	// What the model may do in this reply, beyond reading.
	#ports(
		at: () => ChatMessage,
		live: () => boolean,
		signal: AbortSignal,
	) {
		return {
			on_change: this.#writer
				? (request: ChangeRequest) =>
						run_change({
							writer: this.#writer!,
							reply: at(),
							request,
							signal,
							mode: this.mode,
							wait: () => this.#wait(signal),
						})
				: undefined,
			on_command: this.#shell
				? (request: CommandRequest) =>
						this.#command(at(), request, signal)
				: undefined,
			widgets: this.#sources.length ? this.#port(live) : undefined,
			views: this.#views
				? this.#view_port(at, live, signal)
				: undefined,
		};
	}

	#command(
		reply: ChatMessage,
		request: CommandRequest,
		signal: AbortSignal,
	) {
		const runner = this.#shell!;

		return run_command({
			runner,
			reply,
			request,
			signal,
			reason: review_reason(this.mode, this.#rules(), () =>
				runner.allowlisted(request.command),
			),
			wait: () => this.#wait(signal),
		});
	}

	// Resolves when the user approves or declines; a stopped turn declines.
	async #wait(signal: AbortSignal) {
		const decision = await new Promise<Decision>((resolve) => {
			this.#decide = resolve;
			signal.addEventListener('abort', () =>
				resolve({ approve: false }),
			);
		});

		this.#decide = undefined;

		return decision;
	}

	#on_event(reply: ChatMessage, event: ReplyEvent) {
		if (event.type === 'text') {
			this.#end_thinking(reply);
			reply.text += event.delta;
		} else if (event.type === 'thinking') {
			if (reply.thinking) reply.thinking.text += event.delta;
		} else if (event.type === 'tool_start')
			this.activity = event.name;
		else {
			// Assign then read back: `??=` would return the raw object, not the proxy.
			reply.telemetry ??= { requests: [], tools: [] };

			if (event.type === 'request') {
				const { type: _, ...record } = event;
				reply.telemetry.requests.push(record);
			} else {
				const { type: _, ...record } = event;
				reply.telemetry.tools.push(record);
			}
		}
	}

	// The model has started answering (or the turn ended): thinking time stops.
	#end_thinking(reply: ChatMessage) {
		const { thinking } = reply;

		if (thinking && thinking.ms === undefined)
			thinking.ms = Math.max(0, Date.now() - thinking.started_at);
	}

	#settle(turn: AbortController) {
		if (this.#turn !== turn) return;

		if (this.#reply) this.#end_thinking(this.#reply);
		this.#turn = undefined;
		this.#reply = undefined;
		this.activity = undefined;
		this.queue.settle();
		this.phase = 'idle';
		void this.#drain();
	}

	// Takes the steering messages as one user message and starts a new
	// reply after it. Undefined when there are none.
	#steering(reply: ChatMessage) {
		const taken = this.queue.take_steering();

		if (!taken.length) return undefined;
		const images = taken.flatMap((t) => t.images);

		const user: ChatMessage = {
			role: 'user',
			text: taken.map((t) => t.text).join('\n\n'),
			...(images.length && { images }),
		};

		this.#end_thinking(reply);
		this.messages.push(user, {
			role: 'assistant',
			text: '',
			thinking: { text: '', started_at: Date.now() },
		});
		this.#reply = this.messages.at(-1)!;

		return user;
	}

	// Adds to the queue. Steering applies only while a reply runs; when
	// idle, the queue starts at once.
	enqueue(
		text: string,
		images?: readonly ImageAttachment[],
		kind: QueueKind = 'message',
	) {
		const steer = kind === 'steer' && this.phase === 'replying';

		const item = this.queue.add(
			text,
			images,
			kind === 'steer' && !steer ? 'message' : kind,
		);

		if (this.phase === 'idle') void this.#drain();

		return item;
	}

	// Sends queued items in order while idle. A failed send stops it, and
	// keeps the message for the next try; the next turn that ends restarts it.
	async #drain() {
		if (this.#draining) return;
		this.#draining = true;

		try {
			for (;;) {
				// Let the app see the turn end (and save it) first.
				await new Promise((resolve) => setTimeout(resolve, 0));

				if (this.#disposed || this.phase !== 'idle' || this.error)
					return;
				const item = this.queue.shift();

				if (!item) return;

				if (item.kind === 'command') {
					try {
						await this.run_queued_command?.(item.text);
					} catch {
						/* the app reports its own command errors */
					}
				} else {
					const count = this.messages.length;
					await this.send(item.text, item.images);

					if (this.messages.length === count)
						this.queue.put_back(item);
				}
			}
		} finally {
			this.#draining = false;
		}
	}

	get sources(): readonly WidgetSourceInfo[] {
		return this.#sources;
	}

	// Widgets shown in the pinned area, oldest first.
	get pinned(): Widget[] {
		return this.widgets.filter((w) => w.pinned);
	}

	// What a session keeps to start its pinned widgets again.
	pins(): PinnedWidget[] {
		return this.pinned.map((w) => ({
			source: w.source,
			args: { ...w.args },
			...(this.#records.has(w.id) && {
				reply_id: this.#records.get(w.id)!.id,
			}),
		}));
	}

	// Starts a widget. During a reply it shows there with a marker, until it is
	// pinned; a user command starts one outside any reply, already pinned.
	// Throws on a bad source or arguments.
	watch(source: string, args: Record<string, string> = {}): Widget {
		if (this.#disposed)
			throw new Error('The conversation has ended.');
		const found = this.#sources.find((s) => s.name === source);

		if (!found)
			throw new Error(
				`Unknown source "${source}". Available: ${this.#sources.map((s) => s.name).join(', ') || 'none'}.`,
			);

		for (const key of Object.keys(args))
			if (!Object.hasOwn(found.args, key))
				throw new Error(
					`Unknown argument "${key}" for ${source}. Arguments: ${Object.keys(found.args).join(', ') || 'none'}.`,
				);

		for (const [key, spec] of Object.entries(found.args)) {
			const value = args[key];

			if (
				value === undefined
					? spec.required
					: typeof value !== 'string'
			)
				throw new Error(
					`${source} needs ${key}: ${spec.description}`,
				);

			if (typeof value === 'string' && value.length > 4096)
				throw new Error(`${key} is too long.`);
		}

		const reply = this.phase === 'replying' ? this.#reply : undefined;
		const id = this.#next_widget++;
		let record: WidgetRecord | undefined;

		const widget = new Widget(id, found, args, {
			in_reply: !!reply,
			on_change: (w) => {
				if (!record) return;
				record.value = w.value;
				record.updated_at = w.updated_at;
				record.live = w.live;
			},
		});

		widget.pinned = !reply;
		this.widgets = [...this.widgets, widget];

		if (reply) {
			reply.widgets ??= [];
			reply.widgets.push({
				id,
				source,
				args: { ...args },
				value: widget.value,
				updated_at: widget.updated_at,
				live: widget.live,
			});
			// Read back the proxy, so later updates reach the message.
			record = reply.widgets.at(-1);

			if (record) this.#records.set(id, record);
			reply.text += widget_marker(id);
		}

		return widget;
	}

	// Moves a live widget to the pinned area. False if it is not live.
	pin(id: number): boolean {
		const widget = this.widgets.find((w) => w.id === id);

		if (!widget) return false;
		widget.pinned = true;
		const record = this.#records.get(id);

		if (record) record.pinned = true;

		return true;
	}

	// Stops a widget and takes it out of the list. A reply keeps it, ended.
	// False if it is not live.
	unwatch(id: number): boolean {
		const widget = this.widgets.find((w) => w.id === id);

		if (!widget) return false;
		widget.stop();
		widget.pinned = false;
		const record = this.#records.get(id);

		if (record) record.pinned = false;
		this.#records.delete(id);
		this.widgets = this.widgets.filter((w) => w !== widget);

		return true;
	}

	#stop_widgets() {
		const all = this.widgets;
		this.widgets = [];
		this.#records.clear();

		for (const widget of all) widget.stop();
	}

	// After messages were dropped: stop the widgets their replies pinned.
	#prune() {
		const kept = new Set(
			this.messages.flatMap((m) => m.widgets?.map((w) => w.id) ?? []),
		);

		for (const widget of this.widgets)
			if (widget.in_reply && !kept.has(widget.id))
				this.unwatch(widget.id);
	}

	#port(live: () => boolean): WidgetPort {
		const find = (id: number) => {
			const widget = this.widgets.find((w) => w.id === id);

			if (!widget) throw new Error(`No live widget ${id}.`);

			return widget;
		};

		const label = (w: Widget) =>
			[w.source, args_text({ ...w.args })].filter(Boolean).join(' ');

		return {
			sources: this.#sources.map(({ name, description, args }) => ({
				name,
				description,
				args,
			})),
			watch: async (source, args) => {
				if (!live()) throw new Error('This reply has ended.');
				const widget = this.watch(source, args);
				await widget.ready();

				return `Watching ${label(widget)} as widget ${widget.id}. The user sees it in your reply and it keeps updating, and it stays live after your reply ends. Leave it running: the user can pin it with the pin control in its header or Ctrl+P. Current value:\n${widget.value.text}`;
			},
			read: (id) => {
				const widget = find(id);

				const seconds = Math.max(
					0,
					Math.round((Date.now() - widget.updated_at) / 1000),
				);

				return `${widget.value.text}\n\n(${label(widget)}; status ${widget.value.status}; updated ${seconds}s ago)`;
			},
			pin: (id) => {
				const widget = find(id);
				this.pin(id);

				return `Pinned widget ${id} (${label(widget)}). It now stays visible beside the conversation instead of in your reply.`;
			},
			unwatch: (id) => {
				const widget = find(id);
				this.unwatch(id);

				return `Stopped widget ${id} (${label(widget)}).`;
			},
		};
	}

	#view_port(
		at: () => ChatMessage,
		live: () => boolean,
		signal: AbortSignal,
	): ViewPort {
		return {
			create: (name, template, script) => {
				const reply = at();

				return create_view(
					this.#views!,
					reply,
					() => live() && reply === this.#reply,
					signal,
					{ name, template, script },
				);
			},
		};
	}

	approve(after?: string) {
		this.#decide?.({ approve: true, after });
	}

	// Approve the pending change and stop asking for the rest of the session.
	// Writes the policy always reviews (outside the workspace) still ask.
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
	): Promise<{
		draft: string;
		images: ImageAttachment[];
		summary: RevertSummary;
	}> {
		this.#require_idle('rewinding');
		const turn = this.turns[turn_index];

		if (!turn) throw new Error(`No turn ${turn_index} to rewind to.`);

		const images: ImageAttachment[] = $state.snapshot(
			turn.user_images,
		);

		const summary = files
			? await this.#revert_from(turn.at_message)
			: { reverted: 0, stale: [], failed: [] };

		if (this.#disposed)
			return {
				draft: turn.user_text,
				images,
				summary,
			};
		this.error = undefined;
		this.messages.splice(turn.at_message);
		this.#prune();

		return {
			draft: turn.user_text,
			images,
			summary,
		};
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
				const outcome = await revert_change(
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

	restore(
		messages: readonly ChatMessage[],
		pins: readonly PinnedWidget[] = [],
	) {
		if (this.phase !== 'idle')
			throw new Error(
				'Finish the current turn before changing sessions.',
			);
		this.error = undefined;
		this.#stop_widgets();
		this.messages = messages.map(anchored);

		const used = this.messages.flatMap(
			(m) => m.widgets?.map((w) => w.id) ?? [],
		);

		this.#next_widget = Math.max(0, ...used) + 1;

		// Pinned widgets start again; one whose source is gone is dropped.
		for (const pin of pins) {
			try {
				const widget = this.watch(pin.source, pin.args);
				widget.pinned = true;

				const record = this.messages
					.flatMap((m) => m.widgets ?? [])
					.find((w) => w.id === pin.reply_id);

				if (record) {
					record.pinned = true;
					this.#records.set(widget.id, record);
				}
			} catch {
				/* the source is gone */
			}
		}
	}

	dispose() {
		this.#disposed = true;
		this.#turn?.abort();
		this.#stop_widgets();
	}
}
