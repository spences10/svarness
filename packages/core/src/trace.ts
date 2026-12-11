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
	// The tool's name, the model's, or `check`.
	name: string;
	started_at: number;
	// Null for a tool call that has not ended: running, or never finished.
	ended_at: number | null;
	duration_ms: number | null;
	failed: boolean;
	error_text: string | null;
	exit_code: number | null;
	provider: string | null;
	model: string | null;
	input_tokens: number | null;
	output_tokens: number | null;
	cache_read_tokens: number | null;
	cache_write_tokens: number | null;
	cost_usd: number | null;
	// Sessions of agents this span started. Nothing fills it yet: events
	// carry no link between sessions, which team mode will supply.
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
	// The workspace that recorded it; null when nothing is recorded.
	workspace: string | null;
	started_at: number | null;
	ended_at: number | null;
	prompts: readonly TracePrompt[];
	failures: number;
	// The newest event read; a changed value means the log grew.
	last_event: number;
	// True when older events were left out (max_trace_events).
	capped: boolean;
};

// A span with what its row stored: the arguments and the output of a
// tool call, or a request's record. Text is already redacted and capped.
export type TraceSpanDetail = TraceSpan & {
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
