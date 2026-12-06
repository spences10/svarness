import type { Thinking } from '@svarness/core';
import { inline_plain } from '@svarness/markdown';
import { thinking_label } from '@svarness/view';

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
