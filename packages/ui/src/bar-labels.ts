import { split_list_row } from '@svarness/directives';
import type { NoticeLine } from '@svarness/view';
import { getContext, setContext } from 'svelte';
import { get_primitives } from './primitives.ts';

export const bar_cells = 20;
const column = Symbol('notice-bar-column');

// One label column per command, with room for the bar and its value.
export function notice_column(
	lines: NoticeLine[],
	room: number | undefined,
	measure: (text: string) => number,
) {
	let labels = 0;
	let values = 4; // 100%

	for (const line of lines) {
		if (Array.isArray(line)) continue;
		const { directive, args, body } = line;

		if (directive === 'progress')
			labels = Math.max(labels, measure(String(args.label ?? '')));

		if (
			directive !== 'chart' ||
			args.type === 'sparkline' ||
			!Array.isArray(body)
		)
			continue;

		for (const row of body) {
			const [label, value] = split_list_row(row);
			labels = Math.max(labels, measure(label.trim()));
			values = Math.max(values, measure(value.trim()));
		}
	}

	return Math.min(
		labels + 1,
		Math.max(0, (room ?? Infinity) - bar_cells - values - 1),
	);
}

export const set_bar_column = (read: () => number) =>
	setContext(column, read);

export function bar_label() {
	const shared = getContext<(() => number) | undefined>(column);
	const primitives = get_primitives();

	return (label: string, fallback?: number) => {
		const start = shared?.() ?? fallback;

		if (start === undefined) return label ? label + '  ' : '';
		const gap = start - primitives.text_width(label);

		// Keep the whole model or tool name above its bar on narrow screens.
		if (shared && gap <= 0 && label)
			return label + '\n' + ' '.repeat(start);

		return label + ' '.repeat(Math.max(label ? 1 : 0, gap));
	};
}
