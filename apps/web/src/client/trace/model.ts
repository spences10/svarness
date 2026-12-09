// What the trace page works out from a trace: its address, which spans
// show, where each sits on the time axis, and which failure comes next.
import type { TracePrompt, SessionTrace } from '@svarness/core';
import { duration_text, language_of } from '@svarness/view';

// The page's address: #/session for the current session, #/session/<id>
// for another, either with ?span=<span id> for the selected span.
export type TraceRoute = {
	// Undefined: the current session.
	session: string | undefined;
	span: number | undefined;
};

const prefix = '#/session';

export function parse_trace_route(
	hash: string,
): TraceRoute | undefined {
	const [path, query = ''] = hash.split('?');

	if (path !== prefix && !path.startsWith(prefix + '/'))
		return undefined;

	let session: string | undefined;

	try {
		session = decodeURIComponent(path.slice(prefix.length + 1));
	} catch {
		return undefined;
	}

	const raw = new URLSearchParams(query).get('span');

	return {
		session: session || undefined,
		span: raw && /^\d{1,15}$/.test(raw) ? Number(raw) : undefined,
	};
}

export const spans_of = (prompts: readonly TracePrompt[]) =>
	prompts.flatMap((prompt) =>
		prompt.runs.flatMap((run) => run.spans),
	);

// The next failed span after `selected` in page order, wrapping; the
// first failure when nothing, or a span not on the page, is selected.
export function failure_after(
	trace: SessionTrace,
	selected: number | undefined,
) {
	const all = spans_of(trace.prompts);
	const at = all.findIndex((span) => span.id === selected);
	const from = at < 0 ? 0 : at + 1;

	return [...all.slice(from), ...all.slice(0, from)].find(
		(span) => span.failed,
	)?.id;
}

export type TimeBar = { left: number; width: number };

const least = 0.6;

// Where a stretch of time sits on the axis from `from` to `to`, as
// percentages. One that has not ended runs to the end of the axis; every
// bar keeps a visible width.
export function time_bar(
	started_at: number,
	ended_at: number | null,
	from: number,
	to: number,
): TimeBar {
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

export const span_time_text = (ms: number | null) =>
	ms === null ? 'running' : duration_text(ms);

// Local time of day, 14:03:09.
export const clock_text = (at: number) =>
	new Date(at).toLocaleTimeString([], { hour12: false });

// The extension of a `read` call's path argument, in its JSON text.
const read_extension =
	/"path"\s*:\s*"(?:[^"\\]*\/)?[^"\\/]+\.([A-Za-z0-9]+)"/;

// The language a tool call's output is highlighted as: a `read` by its
// path argument's extension, anything else plain (undefined).
export function output_language(
	name: string,
	args: string | null,
): string | undefined {
	if (name !== 'read' || !args) return undefined;

	const extension = read_extension.exec(args)?.[1];

	return language_of(extension);
}
