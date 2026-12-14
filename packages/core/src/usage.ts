// Usage totals for the session and workspace.

export type UsageScope = 'session' | 'workspace';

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

// What one agent of the session used; its totals are in the summary's.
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
	// How long its sandboxes were open this run; absent without one.
	sandbox_ms?: number;
};

export type UsageSummary = {
	// Tokens and cost include side requests. For a session, every field
	// includes its agents'; the workspace's include all agents' by
	// themselves, as they are sessions of the workspace.
	totals: UsageTotals;
	tools: ToolUsage[];
	// Side requests by kind; absent when there were none.
	side?: SideUsage[];
	// A line per agent of the session, oldest first; absent when there were
	// none. Session scope only.
	agents?: AgentUsage[];
};

// What requests made beside the conversation (a suggestion, a session name)
// added, by kind. Their tokens and cost are already in the totals.
export type SideUsage = {
	kind: string;
	requests: number;
	input_tokens: number;
	output_tokens: number;
	cache_read_tokens: number;
	cost_usd: number;
};
