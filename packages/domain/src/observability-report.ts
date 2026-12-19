export type ObservabilityRange = {
	from: number;
	to: number;
	offset_ms?: number;
};

export const observability_ranges = [
	'24h',
	'7d',
	'30d',
	'all',
] as const;

export type ObservabilityRangeName =
	(typeof observability_ranges)[number];

export const default_observability_range =
	'7d' satisfies ObservabilityRangeName;

export type ObservabilityTotals = {
	cost_usd: number;
	sessions: number;
	turns: number;
	requests: number;
	tool_calls: number;
	tool_errors: number;
	error_rate: number;
	input_tokens: number;
	output_tokens: number;
	cache_read_tokens: number;
};

export type ObservabilityDay = {
	day: string;
	cost_usd: number;
	turns: number;
};

export type ObservabilityTool = {
	name: string;
	label?: string;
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

export type ObservabilityFailure = {
	ts: number;
	workspace: string;
	session_id: string;
	turn_id: string;
	call_id: string;
	span_id: number;
	tool_name: string;
	label?: string | null;
	error_text: string;
	exit_code: number | null;
};

export type ObservabilityOverview = {
	totals: ObservabilityTotals;
	latency?: { p50_ms: number; p95_ms: number };
	days: ObservabilityDay[];
	slowest_tools: ObservabilityTool[];
	recent_sessions: ObservabilitySession[];
};

export type SessionsFilter = {
	search?: string;
	workspace?: string;
	limit?: number;
};

export type ObservabilitySessions = {
	sessions: ObservabilitySession[];
	workspaces: string[];
};

export type ObservabilityTools = {
	tools: ObservabilityTool[];
	failures: ObservabilityFailure[];
};

export type ObservabilityReports = {
	overview(range: ObservabilityRange): ObservabilityOverview;
	sessions(
		range: ObservabilityRange,
		filter?: SessionsFilter,
	): ObservabilitySessions;
	tools(range: ObservabilityRange): ObservabilityTools;
};
