import type { Conversation } from '@svarness/core';
import {
	no_live_widget_text,
	no_live_widgets_text,
} from '@svarness/view';
import { parse_watch } from './watch-completion';

// Where a widget shows: pinned, or inside a reply.
const widget_place = (w: { pinned: boolean; in_reply: boolean }) => {
	if (w.pinned) return ' · pinned';

	return w.in_reply ? ' · in a reply' : '';
};

export const widget_label = (w: {
	source: string;
	args: Readonly<Record<string, string>>;
}) =>
	[
		w.source,
		...Object.entries(w.args).map(
			([k, v]) =>
				`${k}=${/^[\w./:@-]+$/.test(v) ? v : JSON.stringify(v)}`,
		),
	].join(' ');

// /widgets: the live widgets and where each shows.
export function widgets_command(chat: Conversation) {
	return {
		kind: 'message' as const,
		text: chat.widgets.length
			? chat.widgets
					.map(
						(w) =>
							`${w.id} · ${widget_label(w)} · ${w.value.status}${widget_place(w)}`,
					)
					.join('\n')
			: no_live_widgets_text,
	};
}

// The widget id a command was given, as a positive whole number.
function widget_id(args: string, usage: string) {
	const id = Number(args.trim());

	if (!Number.isInteger(id) || id < 1) throw new Error(usage);

	return id;
}

// /pin <id>: moves a live widget from a reply to the pinned area.
export function pin_command(args: string, chat: Conversation) {
	const id = widget_id(
		args,
		'Usage: /pin <id>. /widgets lists them.',
	);

	if (!chat.pin(id)) throw new Error(no_live_widget_text(id));

	return { kind: 'message' as const, text: `Pinned widget ${id}.` };
}

// /unwatch [id]: no id stops the newest pinned widget, like the ^X key.
export function unwatch_command(args: string, chat: Conversation) {
	const newest = chat.pinned.at(-1);

	const id =
		args.trim() === '' && newest
			? newest.id
			: widget_id(args, 'Usage: /unwatch <id>. /widgets lists them.');

	if (!chat.unwatch(id)) throw new Error(no_live_widget_text(id));

	return { kind: 'message' as const, text: `Stopped widget ${id}.` };
}

// /watch: pins a live widget from a source and its arguments.
export function watch_command(args: string, chat: Conversation) {
	const { source, args: values } = parse_watch(args, chat.sources);
	const widget = chat.watch(source, values);

	return {
		kind: 'message' as const,
		text: `Watching ${widget_label(widget)} · widget ${widget.id} · pinned · /unwatch ${widget.id} or × to stop`,
	};
}
