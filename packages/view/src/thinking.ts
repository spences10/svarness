// How a model's reasoning is labelled in the terminal and the browser twin.
import { inline_plain } from '@svarness/markdown';
import {
	thinking_active_prefix,
	thinking_done_prefix,
} from './wording/index.ts';

// 4s, 1m 15s.
export function format_elapsed(ms: number) {
	const seconds = Math.floor(ms / 1000);

	return seconds < 60
		? `${seconds}s`
		: `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
}

// "Thinking… 4s" while it runs, "Thought for 4s" after.
export const thinking_label = (active: boolean, ms: number) =>
	(active ? thinking_active_prefix : thinking_done_prefix) +
	format_elapsed(ms);

// The last non-empty line of the reasoning, on one line, without its inline markdown.
export function latest_line(text: string) {
	return inline_plain(
		text.split('\n').findLast((line) => line.trim()) ?? '',
	);
}

// What the Thinking block shows. Collapsed: one line with the time and the
// latest line of reasoning, without its inline markdown. A finished block that thought for under a second
// and said nothing is not worth a line.
export function thinking_view(
	thinking: { text: string },
	elapsed: number,
	active: boolean,
	open: boolean,
	width: number,
) {
	const text = thinking.text.trim();
	const visible = active || !!text || elapsed >= 1000;
	let header = `${open ? '▾' : '▸'} ${thinking_label(active, elapsed)}`;

	if (!open && text) {
		const last = inline_plain(
			text.split('\n').findLast((line) => line.trim()) ?? '',
		);

		const room = Math.max(0, width - header.length - 3);

		let tail = last;

		if (last.length > room)
			tail = room > 1 ? last.slice(0, room - 1) + '…' : '';

		if (tail) header += ' · ' + tail;
	}

	return { visible, header, empty: !text };
}
