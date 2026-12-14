import type {
	ChatMessage,
	PinnedWidget,
	WidgetPort,
	WidgetRecord,
	WidgetSource,
} from '@svarness/domain';
import type { Conversation } from './conversation.svelte.ts';
import { widget_marker } from './markers.ts';
import { args_text } from './transcript.ts';
import type { Widget } from './widget.svelte.ts';

// What the model may do with live widgets during a reply.
export function widget_port(
	chat: Pick<
		Conversation,
		'widgets' | 'sources' | 'watch' | 'pin' | 'unwatch'
	>,
	live: () => boolean,
): WidgetPort {
	const find = (id: number) => {
		const widget = chat.widgets.find((w) => w.id === id);

		if (!widget) throw new Error(`No live widget ${id}.`);

		return widget;
	};

	const label = (w: Widget) =>
		[w.source, args_text({ ...w.args })].filter(Boolean).join(' ');

	return {
		sources: chat.sources.map(({ name, description, args }) => ({
			name,
			description,
			args,
		})),
		watch: async (source, args) => {
			if (!live()) throw new Error('This reply has ended.');
			const widget = chat.watch(source, args);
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
			chat.pin(id);

			return `Pinned widget ${id} (${label(widget)}). It now stays visible beside the conversation instead of in your reply.`;
		},
		unwatch: (id) => {
			const widget = find(id);
			chat.unwatch(id);

			return `Stopped widget ${id} (${label(widget)}).`;
		},
	};
}

// The source a widget may start from, after checking its arguments. Throws
// on an unknown source, an unknown or missing argument, or one too long.
export function checked_source(
	sources: readonly WidgetSource[],
	source: string,
	args: Record<string, string>,
): WidgetSource {
	const found = sources.find((s) => s.name === source);

	if (!found)
		throw new Error(
			`Unknown source "${source}". Available: ${sources.map((s) => s.name).join(', ') || 'none'}.`,
		);

	for (const key of Object.keys(args))
		if (!Object.hasOwn(found.args, key))
			throw new Error(
				`Unknown argument "${key}" for ${source}. Arguments: ${Object.keys(found.args).join(', ') || 'none'}.`,
			);

	for (const [key, spec] of Object.entries(found.args)) {
		const value = args[key];

		if (
			value === undefined ? spec.required : typeof value !== 'string'
		)
			throw new Error(`${source} needs ${key}: ${spec.description}`);

		if (typeof value === 'string' && value.length > 4096)
			throw new Error(`${key} is too long.`);
	}

	return found;
}

// Starts a restored session's pinned widgets again, each with the reply
// record it was pinned from; one whose source is gone is dropped.
export function restart_pins(
	chat: Pick<Conversation, 'watch' | 'messages'>,
	pins: readonly PinnedWidget[],
	records: Map<number, WidgetRecord>,
) {
	for (const pin of pins) {
		try {
			const widget = chat.watch(pin.source, pin.args);
			widget.pinned = true;

			const record = chat.messages
				.flatMap((m) => m.widgets ?? [])
				.find((w) => w.id === pin.reply_id);

			if (record) {
				record.pinned = true;
				records.set(widget.id, record);
			}
		} catch {
			/* the source is gone */
		}
	}
}

// Shows a widget in `reply` with its marker, and returns the record the
// widget's updates write to.
export function add_reply_widget(
	reply: ChatMessage,
	widget: Widget,
): WidgetRecord | undefined {
	reply.widgets ??= [];
	reply.widgets.push({
		id: widget.id,
		source: widget.source,
		args: { ...widget.args },
		value: widget.value,
		updated_at: widget.updated_at,
		live: widget.live,
	});
	reply.text += widget_marker(widget.id);

	// Read back the proxy, so later updates reach the message.
	return reply.widgets.at(-1);
}
