// How a model's reasoning is labelled in the terminal and the browser twin.
import { inline_plain } from '@svarness/markdown';
import {
	thinking_active_prefix,
	thinking_done_prefix,
} from './wording/index.ts';

// 4s, 1m 15s.
export function format_elapsed(ms: number) {
	const seconds = Math.floor(ms / 1000);

	return seconds < 60
		? `${seconds}s`
		: `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
}

// "Thinking… 4s" while it runs, "Thought for 4s" after.
export const thinking_label = (active: boolean, ms: number) =>
	(active ? thinking_active_prefix : thinking_done_prefix) +
	format_elapsed(ms);

// The last non-empty line of the reasoning, on one line, without its inline markdown.
export function latest_line(text: string) {
	return inline_plain(
		text.split('\n').findLast((line) => line.trim()) ?? '',
	);
}

// The transcript only mounts a thinking row once it has text.
export function thinking_header(
	text: string,
	elapsed: number,
	active: boolean,
	open: boolean,
	width: number,
) {
	const header = `${open ? '▾' : '▸'} ${thinking_label(active, elapsed)}`;
	const room = width - header.length - 3;

	if (open || room < 2) return header;
	const last = latest_line(text);

	const tail =
		last.length > room ? last.slice(0, room - 1) + '…' : last;

	return tail ? `${header} · ${tail}` : header;
}
