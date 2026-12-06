import type { Thinking } from '@svarness/core';
import { inline_plain } from '@svarness/markdown';

export const no_reasoning_text =
	'No reasoning text from this provider';

export const waiting_text = 'Waiting for reasoning…';

export function format_elapsed(ms: number) {
	const seconds = Math.floor(ms / 1000);

	return seconds < 60
		? `${seconds}s`
		: `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
}

// What the Thinking block shows. Collapsed: one line with the time and the
// latest line of reasoning, without its inline markdown. A finished block that thought for under a second
// and said nothing is not worth a line.
export function thinking_view(
	thinking: Thinking,
	elapsed: number,
	active: boolean,
	open: boolean,
	width: number,
) {
	const text = thinking.text.trim();
	const visible = active || !!text || elapsed >= 1000;
	const time = format_elapsed(elapsed);
	const label = active ? `Thinking… ${time}` : `Thought for ${time}`;
	let header = `${open ? '▾' : '▸'} ${label}`;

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
