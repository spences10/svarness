import type { WidgetPort } from './contracts';
import type { Conversation } from './conversation.svelte';
import { args_text } from './transcript';
import type { Widget } from './widget.svelte';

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
