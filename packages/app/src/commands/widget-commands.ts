import {
	no_live_widget_text,
	widget_label,
	type Conversation,
} from '@svarness/core';
import { no_live_widgets_text } from '@svarness/presentation';
import { parse_watch } from '../widgets/watch-completion.ts';
import { message } from './commands.ts';

const widget_place = (w: { pinned: boolean; in_reply: boolean }) => {
	if (w.pinned) return ' · pinned';

	return w.in_reply ? ' · in a reply' : '';
};

export function widgets_command(chat: Conversation) {
	return message({
		title: 'Live widgets',
		sections: [
			chat.widgets.length
				? {
						rows: chat.widgets.map((w) => ({
							label: '#' + w.id + ' ' + widget_label(w),
							value: w.value.status + widget_place(w),
							tone:
								w.value.status === 'ok'
									? ('success' as const)
									: ('warning' as const),
						})),
					}
				: { text: no_live_widgets_text },
		],
		actions: [
			{ command: '/watch', description: 'Pin a new widget' },
			...(chat.widgets.length
				? [{ command: '/unwatch <id>', description: 'Stop a widget' }]
				: []),
		],
	});
}

function widget_id(args: string, usage: string) {
	const id = Number(args.trim());

	if (!Number.isInteger(id) || id < 1) throw new Error(usage);

	return id;
}

export function pin_command(args: string, chat: Conversation) {
	const id = widget_id(
		args,
		'Usage: /pin <id>. /widgets lists them.',
	);

	if (!chat.pin(id)) throw new Error(no_live_widget_text(id));

	return message(`Pinned widget ${id}.`);
}

export function watch_command(args: string, chat: Conversation) {
	const { source, args: values } = parse_watch(args, chat.sources);
	const widget = chat.watch(source, values);

	return message(
		`Watching ${widget_label(widget)} (widget #${widget.id}, pinned). Use /unwatch ${widget.id} or × to stop`,
	);
}

export function unwatch_command(args: string, chat: Conversation) {
	const newest = chat.pinned.at(-1);

	const id =
		args.trim() === '' && newest
			? newest.id
			: widget_id(args, 'Usage: /unwatch <id>. /widgets lists them.');

	if (!chat.unwatch(id)) throw new Error(no_live_widget_text(id));

	return message(`Stopped widget ${id}.`);
}
