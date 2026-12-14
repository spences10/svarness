import type {
	AgentUsage,
	UsageSummary,
	UsageTotals,
} from '@svarness/domain';
import type { AppServices } from '../services.ts';
import type { SessionStores } from '../session-services.svelte.ts';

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

// Session totals and model costs cover the same agents. The workspace
// already counts each agent as a session of its own.
export function usage_services(
	{
		history,
		telemetry,
	}: Pick<SessionStores, 'history' | 'telemetry'>,
	workspace: string,
	current: () => string,
	flush: () => void,
): Pick<AppServices, 'usage' | 'usage_models'> {
	const agents = () => history.agents(workspace, current());

	return {
		usage(scope) {
			flush();

			if (scope === 'workspace') return telemetry.usage(workspace);

			return with_agents(
				telemetry.usage(workspace, current()),
				agents().map((agent) => ({
					name: agent.name,
					totals: telemetry.usage(workspace, agent.id).totals,
				})),
			);
		},
		usage_models: () =>
			telemetry.by_model(workspace, [
				current(),
				...agents().map((a) => a.id),
			]),
	};
}
