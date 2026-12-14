import type { JsonValue } from './extra-tools.ts';

// A session's trace, as the observability log reads it back and the browser
// twin shows it. Types only, like the usage summary: the log's package
// builds them and the page reads them.

export type TraceSpanKind = 'request' | 'tool' | 'check';

// A model request, a tool call, or the check command that ran after the
// turn. No payload: `span_detail` reads that.
export type TraceSpan = {
	// Stable while a call runs and after it ends: the id of its first row.
	id: number;
	kind: TraceSpanKind;
	// A script's nested call links to the recorded codemode start row.
	parent_id?: number;
	// The tool's name, the model's, or `check`.
	name: string;
	started_at: number;
	// Null for a tool call that has not ended: running, or never finished.
	ended_at: number | null;
	duration_ms: number | null;
	failed: boolean;
	// Only a reported stop or abort; an unmatched tool start is not proof.
	interrupted?: boolean;
	error_text: string | null;
	exit_code: number | null;
	provider: string | null;
	model: string | null;
	context_window?: number;
	input_tokens: number | null;
	output_tokens: number | null;
	cache_read_tokens: number | null;
	cache_write_tokens: number | null;
	cost_usd: number | null;
	// Agent sessions linked to this tool call by history, when available.
	child_sessions: readonly string[];
};

// One run of a prompt: the events of one turn_id, ordered as they happened.
export type TraceRun = {
	turn_id: string;
	started_at: number;
	ended_at: number;
	spans: readonly TraceSpan[];
	requests: number;
	tools: number;
	failures: number;
	// How the run's changes were taken back: `undo` reverted its file
	// changes, `rewind` dropped the turn. Null: not reverted.
	reverted: 'undo' | 'rewind' | null;
	input_tokens: number;
	output_tokens: number;
	cost_usd: number;
};

// A prompt is a turn ordinal. It has two runs when the turn was rewound and
// sent again. A steering message sent during a reply starts the next
// ordinal, so the reply's events before and after it are two prompts.
export type TracePrompt = {
	ordinal: number;
	runs: readonly TraceRun[];
};

export type SessionTrace = {
	session_id: string;
	// Known only to the process recording this run. An unmatched start
	// in a saved trace is not evidence that the run is still active.
	active_turn?: string;
	// The workspace that recorded it; null when nothing is recorded.
	workspace: string | null;
	started_at: number | null;
	ended_at: number | null;
	prompts: readonly TracePrompt[];
	// Individual log rows, including unpaired starts/ends and reverts. No payloads.
	events: readonly {
		id: number;
		ts: number;
		ordinal: number;
		type: 'tool_start' | 'tool_end' | 'request' | 'check' | 'revert';
		name: string;
		failed: boolean;
	}[];
	failures: number;
	// The newest event read; a changed value means the log grew.
	last_event: number;
	// True when older events were left out (max_trace_events).
	capped: boolean;
};

// One log entry, read on demand. No history or provider message objects.
export type TraceRawEvent = {
	id: number;
	ts: number;
	type: SessionTrace['events'][number]['type'];
	turn_id: string;
	turn_ordinal: number;
	sequence: number;
	call_id: string | null;
	failed: boolean;
	truncated: boolean;
	payload: JsonValue;
};

// A span with what its row stored: the arguments and the output of a
// tool call, or a request's record. Text is already redacted and capped.
export type TraceSpanDetail = TraceSpan & {
	workspace?: string;
	events?: readonly TraceRawEvent[];
	response_model?: string;
	// Only supplied by the dashboard from a matching saved reply.
	assistant_response?: string;
	turn_id: string;
	turn_ordinal: number;
	call_id: string | null;
	// The tool's arguments as text: the JSON the model sent, indented. For
	// a check, its command.
	arguments: string | null;
	// The tool's result text, or what the check command printed.
	output: string | null;
	// A request's stored record: stop reason.
	stop_reason: string | null;
	// The payload was cut at the size cap.
	truncated: boolean;
};
