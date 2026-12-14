// Aggregates over the events log for the dashboard and terminal reports.

// A span of time in ms since the epoch: `from` included, `to` not.
// `offset_ms` is the viewer's offset from UTC, used to cut days.
export type ObservabilityRange = {
	from: number;
	to: number;
	offset_ms?: number;
};

// The ranges a view offers, newest window first. `all` is every event kept.
export const observability_ranges = [
	'24h',
	'7d',
	'30d',
	'all',
] as const;

export type ObservabilityRangeName =
	(typeof observability_ranges)[number];

export type ObservabilityTotals = {
	cost_usd: number;
	sessions: number;
	turns: number;
	requests: number;
	tool_calls: number;
	tool_errors: number;
	// tool_errors / tool_calls, 0 to 1; 0 with no calls.
	error_rate: number;
	input_tokens: number;
	output_tokens: number;
	cache_read_tokens: number;
};

export type ObservabilityDay = {
	// YYYY-MM-DD in the range's offset.
	day: string;
	cost_usd: number;
	turns: number;
};

export type ObservabilityTool = {
	name: string;
	calls: number;
	errors: number;
	p50_ms: number;
	p95_ms: number;
	max_ms: number;
	total_ms: number;
};

export type ObservabilitySession = {
	session_id: string;
	title?: string;
	model?: string | null;
	workspace: string;
	turns: number;
	tool_calls: number;
	tool_errors: number;
	input_tokens: number;
	output_tokens: number;
	cost_usd: number;
	first_at: number;
	last_at: number;
};

// A failed tool call, with what is needed to find its span.
export type ObservabilityFailure = {
	ts: number;
	workspace: string;
	session_id: string;
	turn_id: string;
	call_id: string;
	// The span's id in the session trace (TraceSpan.id).
	span_id: number;
	tool_name: string;
	error_text: string;
	exit_code: number | null;
};

export type ObservabilityOverview = {
	totals: ObservabilityTotals;
	// Model request latency; absent with no requests.
	latency?: { p50_ms: number; p95_ms: number };
	days: ObservabilityDay[];
	slowest_tools: ObservabilityTool[];
	recent_sessions: ObservabilitySession[];
};

export type SessionsFilter = {
	// Matches the masked session name, ID, workspace path or model,
	// ignoring case.
	search?: string;
	workspace?: string;
	limit?: number;
};

export type ObservabilitySessions = {
	sessions: ObservabilitySession[];
	// Every workspace with events in the range, for the filter.
	workspaces: string[];
};

export type ObservabilityTools = {
	tools: ObservabilityTool[];
	failures: ObservabilityFailure[];
};

// The dashboard's read-only report queries.
export type ObservabilityReports = {
	overview(range: ObservabilityRange): ObservabilityOverview;
	sessions(
		range: ObservabilityRange,
		filter?: SessionsFilter,
	): ObservabilitySessions;
	tools(range: ObservabilityRange): ObservabilityTools;
};
