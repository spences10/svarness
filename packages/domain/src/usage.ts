export type UsageScope = 'session' | 'workspace';

export type UsageTotals = {
	turns: number;
	requests: number;
	tools: number;
	tool_errors: number;
	input_tokens: number;
	output_tokens: number;
	cache_read_tokens: number;
	cost_usd: number;
	duration_ms: number;
};

export type ToolUsage = {
	name: string;
	calls: number;
	errors: number;
	avg_ms: number;
};

export type AgentUsage = {
	name: string;
	turns: number;
	requests: number;
	tools: number;
	input_tokens: number;
	output_tokens: number;
	cache_read_tokens: number;
	cost_usd: number;
	duration_ms: number;
	sandbox_ms?: number;
};

export type UsageSummary = {
	totals: UsageTotals;
	tools: ToolUsage[];
	side?: SideUsage[];
	agents?: AgentUsage[];
};

export type SideUsage = {
	kind: string;
	requests: number;
	input_tokens: number;
	output_tokens: number;
	cache_read_tokens: number;
	cost_usd: number;
};
