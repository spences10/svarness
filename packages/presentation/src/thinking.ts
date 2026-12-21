import { inline_plain } from '@svarness/markdown';
import { clip_text } from './code-lines.ts';
import { format_elapsed } from './format.ts';
import type { TextWidth } from './markdown/text.ts';

export const thinking_label = (active: boolean, ms: number) =>
	(active ? 'Thinking… ' : 'Thought for ') + format_elapsed(ms);

export function latest_line(text: string) {
	return inline_plain(
		text.split('\n').findLast((line) => line.trim()) ?? '',
	);
}

export function thinking_header(
	text: string,
	elapsed: number,
	active: boolean,
	open: boolean,
	width: number,
	measure: TextWidth,
) {
	const header = thinking_label(active, elapsed);

	const prefix = header + ' · ';
	const room = width - measure(prefix);

	if (open || room < 2) return header;
	const tail = clip_text(latest_line(text), room, measure);

	return tail ? prefix + tail : header;
}
