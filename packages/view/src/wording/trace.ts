// The session trace: each prompt's model requests and tool calls on a
// time axis, from the observability log.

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
