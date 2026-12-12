import type {
	AgentUsage,
	UsageSummary,
	UsageTotals,
} from '@svarness/core';
import type { TelemetryStore } from '@svarness/telemetry';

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
		telemetry: Pick<
			TelemetryStore,
			'usage' | 'totals_with_side' | 'top_tools'
		>;
	},
	workspace: string,
	id?: string,
	// Called first, to save what the totals read.
	before?: () => void,
): UsageSummary {
	before?.();

	if (id === undefined) return telemetry.usage(workspace);

	const agents = history.agents(workspace, id);

	if (!agents.length) return telemetry.usage(workspace, id);

	const own = telemetry.totals_with_side(workspace, id);
	const session_ids = [id];
	const lines: AgentUsage[] = [];
	let totals = own.totals;

	for (const agent of agents) {
		const { totals: used } = telemetry.totals_with_side(
			workspace,
			agent.id,
		);

		const { tool_errors: _, ...line } = used;
		lines.push({ name: agent.name, ...line });
		totals = add_totals(totals, used);
		session_ids.push(agent.id);
	}

	return {
		...own,
		totals,
		agents: lines,
		tools: telemetry.top_tools(workspace, session_ids),
	};
}
