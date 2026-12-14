import type { SessionTrace, TracePrompt } from '@svarness/core';
import { duration_text } from './format.ts';

export const spans_of = (prompts: readonly TracePrompt[]) =>
	prompts.flatMap((prompt) =>
		prompt.runs.flatMap((run) => run.spans),
	);

// Advance in display order, wrapping at the last failure.
export function failure_after(
	trace: Pick<SessionTrace, 'prompts'>,
	selected: number | undefined,
) {
	const all = spans_of(trace.prompts);
	const from = all.findIndex((span) => span.id === selected) + 1;

	return [...all.slice(from), ...all.slice(0, from)].find(
		(span) => span.failed,
	)?.id;
}

// Percentages on the same time axis for every bar, including unfinished calls.
export function time_bar(
	started_at: number,
	ended_at: number | null,
	from: number,
	to: number,
) {
	const least = 0.6;
	const length = Math.max(1, to - from);

	const left = Math.min(
		((started_at - from) / length) * 100,
		100 - least,
	);

	const width = Math.max(
		least,
		(((ended_at ?? to) - started_at) / length) * 100,
	);

	return { left, width: Math.min(width, 100 - left) };
}

import { language_of } from './highlight.ts';

export const span_time_text = (ms: number | null) =>
	ms === null ? 'running' : duration_text(ms);

// Local time of day, 14:03:09.
export const clock_text = (at: number) =>
	new Date(at).toLocaleTimeString([], { hour12: false });

// The extension of a `read` call's path argument, in its JSON text.
const read_extension =
	/"path"\s*:\s*"(?:[^"\\]*\/)?[^"\\/]+\.([A-Za-z0-9]+)"/;

export function output_language(
	name: string,
	args: string | null,
): string | undefined {
	if (name !== 'read' || !args) return undefined;

	const extension = read_extension.exec(args)?.[1];

	return language_of(extension);
}
