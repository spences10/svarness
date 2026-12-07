import type { Conversation } from '@svarness/core';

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

	if (!chat.pin(id)) throw new Error(`No live widget ${id}.`);

	return { kind: 'message' as const, text: `Pinned widget ${id}.` };
}

// /unwatch [id]: no id stops the newest pinned widget, like the ^X key.
export function unwatch_command(args: string, chat: Conversation) {
	const newest = chat.pinned.at(-1);

	const id =
		args.trim() === '' && newest
			? newest.id
			: widget_id(args, 'Usage: /unwatch <id>. /widgets lists them.');

	if (!chat.unwatch(id)) throw new Error(`No live widget ${id}.`);

	return { kind: 'message' as const, text: `Stopped widget ${id}.` };
}
