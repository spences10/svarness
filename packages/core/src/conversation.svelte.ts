import {
	max_view_data_bytes,
	validate_template,
} from '@svarness/views';
import { untrack } from 'svelte';
import type {
	ChangeRequest,
	ChatMessage,
	ChatModel,
	Checker,
	CheckResult,
	ContextStore,
	FileChange,
	ImageAttachment,
	Mode,
	ViewPort,
	ViewRecord,
	ViewRunner,
	PinnedWidget,
	WidgetPort,
	WidgetRecord,
	WidgetSource,
	WidgetSourceInfo,
	WorkspaceWriter,
} from './contracts';
import { Widget } from './widget.svelte';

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
	// Live sources a widget can watch. The array is read each time, so the
	// app may add a source after the conversation exists.
	sources?: WidgetSource[];
	// Runs view scripts. Absent: the model cannot build views.
	views?: ViewRunner;
};

// Views one reply may hold.
export const max_views = 8;
const view_name = /^[\p{L}\p{N} ._-]{1,64}$/u;

const error_text = (error: unknown) =>
	error instanceof Error ? error.message : String(error);

function verb_of(change: FileChange) {
	if (change.status === 'applied')
		return change.before === null ? 'Created' : 'Edited';

	if (change.status === 'declined') return 'Declined change to';

	return change.status === 'reverted'
		? 'Reverted change to'
		: 'Failed to change';
}

const change_note = (change: FileChange) =>
	`${verb_of(change)} \`${change.path}\`.`;

const check_note = (check: CheckResult) =>
	`Check \`${check.command}\`: ${check.exitCode === null ? 'no exit code' : `exit code ${check.exitCode}`}.`;

const one_line = (text: string) =>
	text.trim().split('\n')[0].replace(/\s+/g, ' ').trim();

const args_text = (args: Record<string, string>) =>
	Object.entries(args)
		.map(([key, value]) =>
			/^[\w./:@-]+$/.test(value)
				? `${key}=${value}`
				: `${key}=${JSON.stringify(value)}`,
		)
		.join(' ');

const view_note = (view: ViewRecord) =>
	`View "${view.name}" (template + data recorded)`;

const widget_note = (widget: WidgetRecord) =>
	`Watching ${[widget.source, args_text(widget.args)].filter(Boolean).join(' ')}; current value: ${one_line(untrack(() => widget.value.text)) || '(empty)'}`;

// Where a reply shows its edits and check. The conversation appends one at the
// moment the change or the check result is recorded; the model never writes
// them. A marker only counts when the message has that change (or a check), so
// a marker the model writes itself renders as nothing. Each counts once.
export const change_marker = (index: number) =>
	`\n\n::change(index=${index})\n\n`;

export const check_marker = '\n\n::check\n\n';

export const widget_marker = (id: number) =>
	`\n\n::widget(id=${id})\n\n`;

export const view_marker = (index: number) =>
	`\n\n::view(index=${index})\n\n`;

const marker =
	/^::(?:change\(index=(\d+)\)|(check)|widget\(id=(\d+)\)|view\(index=(\d+)\))[ \t]*$/m;

// The assistant text plus a plain record of its file changes and check, so a
// saved or replayed transcript still says what happened to the workspace. The
// markers become their one-line note in place; a change or check with no
// marker gets its note at the end.
export function transcript_text({
	role,
	text,
	changes,
	check,
	widgets,
	views,
}: ChatMessage) {
	if (role !== 'assistant') return text;
	const noted = new Set<number>();
	const watched = new Set<number>();
	const viewed = new Set<number>();
	let checked = false;
	let body = text;
	const parts = text.split(marker);

	if (parts.length > 1) {
		const pieces: string[] = [];
		const add = (piece: string) => piece && pieces.push(piece);

		// split() yields [text, index, check, id, view, text, ...].
		for (let i = 0; i < parts.length; i += 5) {
			add(parts[i].replace(/^(?:[ \t]*\n)+|(?:\n[ \t]*)+$/g, ''));

			if (i + 1 >= parts.length) break;
			const index = parts[i + 1];
			const id = parts[i + 3];
			const view_index = parts[i + 4];

			if (view_index !== undefined) {
				const view = views?.[Number(view_index)];

				if (view && !viewed.has(Number(view_index))) {
					viewed.add(Number(view_index));
					add(`_${view_note(view)}_`);
				}
			} else if (id !== undefined) {
				const widget = widgets?.find((w) => w.id === Number(id));

				if (widget && !watched.has(widget.id)) {
					watched.add(widget.id);
					add(`_${widget_note(widget)}_`);
				}
			} else if (index !== undefined) {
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

	for (const widget of widgets ?? [])
		if (!watched.has(widget.id)) notes.push(widget_note(widget));
	views?.forEach((view, i) => {
		if (!viewed.has(i)) notes.push(view_note(view));
	});

	if (!notes.length) return body;

	return [body, notes.map((note) => `_${note}_`).join('\n')]
		.filter(Boolean)
		.join('\n\n');
}

// The inverse for a restored message: its notes become markers again, so the
// diffs and check reappear where they happened. A note that is gone gets its
// marker at the end.
function anchored(message: ChatMessage): ChatMessage {
	const {
		role,
		text,
		changes,
		check,
		widgets,
		views,
		images,
		thinking,
	} = message;

	if (role === 'user' && images?.length)
		return { role, text, images };

	if (
		role !== 'assistant' ||
		(!changes?.length && !check && !widgets?.length && !views?.length)
	)
		return thinking
			? { role, text, thinking: { ...thinking } }
			: { role, text };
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

	if (check) place(check_note(check), check_marker);
	widgets?.forEach((widget) =>
		place(widget_note(widget), widget_marker(widget.id)),
	);
	views?.forEach((view, i) => place(view_note(view), view_marker(i)));

	return {
		role,
		text: lines.join('\n'),
		changes: changes?.map((c) => ({ ...c })),
		check: check && { ...check },
		// A restored widget is over: it keeps its last value and does not run.
		widgets: widgets?.map((w) => ({
			...w,
			live: false,
			pinned: false,
		})),
		views: views?.map((v) => ({ ...v })),
		thinking: thinking && { ...thinking },
	};
}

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
	#sources: WidgetSource[];
	#views?: ViewRunner;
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
		this.#sources = options.sources ?? [];
		this.#views = options.views;
		this.can_write = !!options.writer;
		this.can_check = !!options.checker;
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
		const reply = this.messages.at(-1)!;
		this.#reply = reply;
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
					if (!live()) return;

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
				widgets: this.#sources.length
					? this.#port(reply, live)
					: undefined,
				views: this.#views
					? this.#view_port(reply, live, signal)
					: undefined,
			});
		} catch (error) {
			if (!live()) return;

			if (signal.aborted)
				reply.text += reply.text ? '\n\n_Stopped._' : '_Stopped._';
			else if (
				!reply.text &&
				!reply.changes?.length &&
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

		this.#settle(turn);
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
		this.phase = 'idle';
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

	#port(reply: ChatMessage, live: () => boolean): WidgetPort {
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
				if (!live() || reply !== this.#reply)
					throw new Error('This reply has ended.');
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
		reply: ChatMessage,
		live: () => boolean,
		signal: AbortSignal,
	): ViewPort {
		return {
			create: (name, template, script) =>
				this.#view(reply, live, signal, name, template, script),
		};
	}

	// Validates first, so a rejected template runs nothing and stores nothing.
	async #view(
		reply: ChatMessage,
		live: () => boolean,
		signal: AbortSignal,
		name: string,
		template: string,
		script: string,
	): Promise<string> {
		const runner = this.#views!;
		const label = typeof name === 'string' ? name.trim() : '';

		if (!view_name.test(label))
			return 'Invalid view name: use 1 to 64 letters, digits, spaces, dots, dashes or underscores. Nothing was shown.';

		if ((reply.views?.length ?? 0) >= max_views)
			return `A reply holds at most ${max_views} views. Nothing was shown.`;
		const checked = validate_template(template);

		if (!checked.ok)
			return `Template rejected; nothing was shown. Fix these and call create_view again:\n${checked.errors.map((e) => `- ${e}`).join('\n')}`;
		let data: unknown;

		try {
			data = await runner.run(script, signal);
		} catch (error) {
			signal.throwIfAborted();

			return `View script failed; nothing was shown: ${error_text(error).slice(0, 500)}`;
		}

		signal.throwIfAborted();
		let json: string | undefined;

		try {
			json = JSON.stringify(data);
		} catch {
			json = undefined;
		}

		if (typeof json !== 'string')
			return 'The view script must return a JSON value. Nothing was shown.';
		const bytes = new TextEncoder().encode(json).length;

		if (bytes > max_view_data_bytes)
			return `View data is ${bytes} bytes; the limit is ${max_view_data_bytes}. Return less. Nothing was shown.`;

		if (!live() || reply !== this.#reply)
			throw new Error('This reply has ended.');
		// Assign then read back: `??=` would return the raw array, not the proxy.
		reply.views ??= [];
		reply.views.push({
			name: label,
			template,
			data: JSON.parse(json),
		});
		const index = reply.views.length - 1;
		reply.text += view_marker(index);

		const preview =
			json.length > 300 ? json.slice(0, 300) + '…' : json;

		return `Showing view "${label}" in your reply (${bytes} bytes of data): ${preview}`;
	}

	async #change(
		reply: ChatMessage,
		request: ChangeRequest,
		signal: AbortSignal,
	): Promise<string> {
		const writer = this.#writer!;
		let path = request.path;
		let before: string | null, review: boolean;

		try {
			// From here on `path` is the writer's resolved path, so the review
			// decision and the write are about the same file.
			({ path, review } = await writer.resolve(path, signal));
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
			// The policy can require review (writes outside the workspace) even in auto mode.
			status: review || this.mode === 'ask' ? 'pending' : 'applying',
			// resolve() returns absolute paths only outside the workspace.
			...(path.startsWith('/') && { outside: true }),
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
