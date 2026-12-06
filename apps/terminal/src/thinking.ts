import type { Thinking } from '@svarness/core';

export function format_elapsed(ms: number) {
	const seconds = Math.floor(ms / 1000);

	return seconds < 60
		? `${seconds}s`
		: `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
}

// What the Thinking block shows. Collapsed: one line with the time and the
// latest line of reasoning. A finished block that thought for under a second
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
		const last =
			text
				.split('\n')
				.findLast((line) => line.trim())
				?.replace(/\s+/g, ' ')
				.trim() ?? '';

		const room = Math.max(0, width - header.length - 3);

		const tail =
			last.length > room
				? room > 1
					? last.slice(0, room - 1) + '…'
					: ''
				: last;

		if (tail) header += ' · ' + tail;
	}

	return { visible, header };
}
