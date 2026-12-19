import { inline_plain } from '@svarness/markdown';
import { cut_to } from './commands/format.ts';
import { disclosure_marker, format_elapsed } from './format.ts';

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
) {
	const header =
		disclosure_marker(open) + thinking_label(active, elapsed);

	const room = width - header.length - 3;

	if (open || room < 2) return header;
	const tail = cut_to(latest_line(text), room);

	return tail ? `${header} · ${tail}` : header;
}
