import type { AnsiSpan } from './ansi-spans.ts';
import { clip_segments } from './code-lines.ts';

export type Keystroke = {
	name: string;
	ctrl: boolean;
	shift: boolean;
	alt: boolean;
	text?: string;
};

export const quit_again_text = 'Press Ctrl+C again to quit';

type Shortcut = readonly [key: string, action: string];

export type KeyHints = Shortcut[];

export function shortcuts(
	...items: (Shortcut | false | undefined)[]
): KeyHints {
	return items.filter((item): item is Shortcut => !!item);
}

export function hint_spans(
	hints: KeyHints | string,
	width?: number,
	measure: (text: string) => number = (text) => text.length,
): AnsiSpan[] {
	if (width !== undefined && width < 1) return [];

	const items = Array.isArray(hints) ? hints : shortcuts(['', hints]);
	const spans: AnsiSpan[] = [];
	const gap = '   ';
	let room = width;

	for (const [i, [key, action]] of items.entries()) {
		const label = (key && action ? ' ' : '') + action;
		const pair: AnsiSpan[] = [];

		if (key) pair.push({ text: key, style: { bold: true } });

		if (label) pair.push({ text: label });

		if (room !== undefined) {
			const cells = (i ? gap.length : 0) + measure(key + label);

			if (cells > room || (cells === room && i + 1 < items.length)) {
				if (!i) return clip_segments(pair, room, measure);
				spans.push({ text: (room > gap.length ? gap : '') + '…' });
				break;
			}

			room -= cells;
		}

		if (i) spans.push({ text: gap });
		spans.push(...pair);
	}

	return spans;
}

export const hint_text = (hints: KeyHints) =>
	hint_spans(hints)
		.map((span) => span.text)
		.join('');
