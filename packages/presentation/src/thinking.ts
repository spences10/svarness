import { inline_plain } from '@svarness/markdown';
import { clip_text } from './code-lines.ts';
import { format_elapsed } from './format.ts';
import type { TextWidth } from './markdown/text.ts';

function latest_line(text: string) {
	return inline_plain(
		text.split('\n').findLast((line) => line.trim()) ?? '',
	);
}

/** The latest line that is only bold text, as models write headings. */
export function thinking_heading(text: string) {
	return text
		.split('\n')
		.map((line) => /^\*\*([^*]+)\*\*$/.exec(line.trim())?.[1].trim())
		.findLast(Boolean);
}

export function thinking_header(
	text: string,
	elapsed: number,
	{
		open,
		width,
		measure,
	}: { open: boolean; width: number; measure: TextWidth },
) {
	const header = 'Thought for ' + format_elapsed(elapsed);

	if (open) return header;

	const prefix = header + ' · ';
	const room = width - measure(prefix);

	if (room < 2) return header;
	const tail = clip_text(latest_line(text), room, measure);

	return tail ? prefix + tail : header;
}
