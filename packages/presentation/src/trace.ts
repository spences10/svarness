import type { SessionTrace, TracePrompt } from '@svarness/domain';
import { duration_text } from './format.ts';
import { language_of } from './highlight.ts';

export const observability_title = 'Observability';

export const observability_views = [
	{ id: 'overview', label: 'Overview' },
	{ id: 'sessions', label: 'Sessions' },
	{ id: 'tools', label: 'Tools' },
] as const;

export const observability_range_labels = {
	'24h': 'Last 24 hours',
	'7d': 'Last 7 days',
	'30d': 'Last 30 days',
	all: 'All time',
} as const;

export const observability_unavailable =
	'The observability log is not available.';

export const observability_empty =
	'Nothing was recorded in this range.';

export const failures_title = 'Recent failures';
export const no_failures_text = 'No failed tool calls in this range.';
export const no_sessions_text = 'No sessions match.';

export const trace_title_text = 'Session trace';

export const trace_unavailable_text =
	'The trace is unavailable: the observability log is not recorded here.';

export const trace_empty_text =
	'Nothing is recorded for this session yet. Tool calls appear as they start and model requests as they finish.';

export const trace_capped_text =
	'Only the newest events are shown; older ones are left out.';

export const failures_only_text = 'Failures only';
export const next_failure_text = 'Next failure';
export const pause_text = 'Pause';
export const resume_text = 'Resume';
export const trace_paused_text = 'Paused: new events are not shown.';
export const trace_live_text = 'Live';
export const trace_search_text = 'Search names and errors';
export const no_trace_matches = 'No matching spans.';
export const no_failed_spans_text = 'No failed spans.';

export const span_not_found_text =
	'This span is not in the log: it was pruned, or belongs to another session.';

export const span_unfinished_text =
	'No end recorded: still running, or it never finished.';

export const span_output_cut_text =
	'The log cut this record at its size limit.';

export const trace_rerun_text = 'Run again after a rewind';
export const trace_undone_text = 'Changes undone';
export const trace_rewound_text = 'Rewound';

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
