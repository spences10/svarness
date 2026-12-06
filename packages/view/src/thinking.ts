// How a model's reasoning is labelled in the terminal and the browser twin.
import { inline_plain } from '@svarness/markdown';

export const no_reasoning_text =
	'No reasoning text from this provider';

export const waiting_text = 'Waiting for reasoning…';

// 4s, 1m 15s.
export function format_elapsed(ms: number) {
	const seconds = Math.floor(ms / 1000);

	return seconds < 60
		? `${seconds}s`
		: `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
}

// "Thinking… 4s" while it runs, "Thought for 4s" after.
export const thinking_label = (active: boolean, ms: number) =>
	(active ? 'Thinking… ' : 'Thought for ') + format_elapsed(ms);

// The last non-empty line of the reasoning, on one line, without its inline markdown.
export function latest_line(text: string) {
	return inline_plain(
		text.split('\n').findLast((line) => line.trim()) ?? '',
	);
}
