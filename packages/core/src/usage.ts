// What the usage readouts of the terminal and the browser twin carry.

export type UsageScope = 'session' | 'workspace';

export const usage_scopes = [
	'session',
	'workspace',
] as const satisfies readonly UsageScope[];

export const is_usage_scope = (value: string): value is UsageScope =>
	value === 'session' || value === 'workspace';

export const usage_unavailable = 'Usage is not available.';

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

export type UsageSummary = {
	totals: UsageTotals;
	tools: ToolUsage[];
	// Secrets masked in tool output, counted from the conversation on
	// screen. Session scope only; absent when none.
	masked?: number;
};
