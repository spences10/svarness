import type {
	AgentUsage,
	UsageSummary,
	UsageTotals,
} from '@svarness/core';

const add_totals = (a: UsageTotals, b: UsageTotals): UsageTotals => ({
	turns: a.turns + b.turns,
	requests: a.requests + b.requests,
	tools: a.tools + b.tools,
	tool_errors: a.tool_errors + b.tool_errors,
	input_tokens: a.input_tokens + b.input_tokens,
	output_tokens: a.output_tokens + b.output_tokens,
	cache_read_tokens: a.cache_read_tokens + b.cache_read_tokens,
	cost_usd: a.cost_usd + b.cost_usd,
	duration_ms: a.duration_ms + b.duration_ms,
});

// A session's usage with its agents' added to the totals and listed, one
// line each. Without agents the summary is returned as it is.
export function with_agents(
	own: UsageSummary,
	agents: readonly { name: string; totals: UsageTotals }[],
): UsageSummary {
	if (!agents.length) return own;

	const lines: AgentUsage[] = agents.map(({ name, totals: t }) => ({
		name,
		turns: t.turns,
		requests: t.requests,
		tools: t.tools,
		input_tokens: t.input_tokens,
		output_tokens: t.output_tokens,
		cache_read_tokens: t.cache_read_tokens,
		cost_usd: t.cost_usd,
		duration_ms: t.duration_ms,
	}));

	return {
		...own,
		totals: agents.reduce(
			(n, a) => add_totals(n, a.totals),
			own.totals,
		),
		agents: lines,
	};
}

// The usage of a session with its agents, or of the whole workspace when
// no session is given (it counts each agent as the session it is).
export function session_usage(
	{
		history,
		telemetry,
	}: {
		history: {
			agents(
				workspace: string,
				id: string,
			): { id: string; name: string }[];
		};
		telemetry: {
			usage(workspace: string, id?: string): UsageSummary;
		};
	},
	workspace: string,
	id?: string,
	// Called first, to save what the totals read.
	before?: () => void,
): UsageSummary {
	before?.();
	const own = telemetry.usage(workspace, id);

	if (id === undefined) return own;

	return with_agents(
		own,
		history.agents(workspace, id).map((agent) => ({
			name: agent.name,
			totals: telemetry.usage(workspace, agent.id).totals,
		})),
	);
}
