import type { AnsiSpan } from './ansi-spans.ts';
import { clip_segments } from './code-lines.ts';
import type { TextWidth } from './markdown/text.ts';

export function clip_unbroken(
	line: AnsiSpan[],
	width: number,
	measure?: TextWidth,
) {
	const text = line.map((span) => span.text).join('');

	return /\s/.test(text.slice(2))
		? line
		: clip_segments(line, width, measure);
}
