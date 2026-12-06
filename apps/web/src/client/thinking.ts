import { inline_plain } from '@svarness/markdown';

export const no_reasoning_text =
	'No reasoning text from this provider';

export const waiting_text = 'Waiting for reasoning…';

export function elapsed_text(ms: number) {
	const seconds = Math.floor(ms / 1000);

	return seconds < 60
		? `${seconds}s`
		: `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
}

// The last non-empty line of the reasoning, on one line, without its inline markdown.
export function latest_line(text: string) {
	return inline_plain(
		text.split('\n').findLast((line) => line.trim()) ?? '',
	);
}
