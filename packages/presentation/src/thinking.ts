import { inline_plain } from '@svarness/markdown';
import { clip_text } from './code-lines.ts';
import { format_elapsed } from './format.ts';
import type { TextWidth } from './markdown/text.ts';

function latest_line(text: string) {
	return inline_plain(
		text.split('\n').findLast((line) => line.trim()) ?? '',
	);
}

export function thinking_header(
	text: string,
	elapsed: number,
	history?: { open: boolean; width: number; measure: TextWidth },
) {
	const header =
		(history ? 'Thought for ' : 'Thinking… ') +
		format_elapsed(elapsed);

	if (history?.open) return header;

	const prefix = header + ' · ';
	let tail = latest_line(text);

	if (history) {
		const room = history.width - history.measure(prefix);

		if (room < 2) return header;
		tail = clip_text(tail, room, history.measure);
	}

	return tail ? prefix + tail : header;
}
