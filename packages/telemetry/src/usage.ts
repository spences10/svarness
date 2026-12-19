import type {
	SideUsage,
	ToolUsage,
	UsageSummary,
	UsageTotals,
} from '@svarness/domain';
import type { Database } from '@svarness/sqlite';

export type ModelUsage = {
	provider: string | null;
	model: string | null;
	cache_write_tokens: number;
	cost_usd: number;
};

type UsageBindings = [workspace: string, sessions: string | null];

function usage_bindings(
	workspace: string,
	sessions?: string | readonly string[],
): UsageBindings {
	return [
		workspace,
		sessions === undefined ? null : JSON.stringify(sessions),
	];
}

const selected = `workspace = ?1 AND
	(?2 IS NULL OR session_id IN (SELECT value FROM json_each(?2)))`;

const totals_sql = `
	WITH usage AS (
		SELECT turn_ordinal, requests, tools, tool_errors, duration_ms,
			input_tokens, output_tokens, cache_read_tokens, cost_usd
		FROM turn_usage WHERE ${selected}
		UNION ALL
		SELECT NULL, 0, 0, 0, 0,
			input_tokens, output_tokens, cache_read_tokens, cost_usd
		FROM side_requests WHERE ${selected}
	)
	SELECT count(turn_ordinal) AS turns,
		coalesce(sum(requests), 0) AS requests,
		coalesce(sum(tools), 0) AS tools,
		coalesce(sum(tool_errors), 0) AS tool_errors,
		coalesce(sum(input_tokens), 0) AS input_tokens,
		coalesce(sum(output_tokens), 0) AS output_tokens,
		coalesce(sum(cache_read_tokens), 0) AS cache_read_tokens,
		coalesce(sum(cost_usd), 0) AS cost_usd,
		coalesce(sum(duration_ms), 0) AS duration_ms
	FROM usage`;

export function usage_reader(db: Database) {
	const totals = db.prepare<UsageTotals, UsageBindings>(totals_sql);

	const models = db.prepare<ModelUsage, UsageBindings>(`
		WITH requests AS (
			SELECT provider, model, cache_write_tokens, cost_usd
			FROM model_requests WHERE ${selected}
			UNION ALL
			SELECT provider, model, cache_write_tokens, cost_usd
			FROM side_requests WHERE ${selected}
		)
		SELECT provider, model, sum(cache_write_tokens) AS cache_write_tokens,
			sum(cost_usd) AS cost_usd
		FROM requests GROUP BY provider, model ORDER BY cost_usd DESC, provider, model`);

	const tools = db.prepare<ToolUsage, UsageBindings>(`
		SELECT name, count(*) AS calls, sum(is_error) AS errors,
			avg(ended_at - started_at) AS avg_ms
		FROM tool_calls WHERE ${selected}
		GROUP BY name ORDER BY calls DESC, name LIMIT 5`);

	const by_kind = db.prepare<SideUsage, UsageBindings>(`
		SELECT kind, count(*) AS requests,
			sum(input_tokens) AS input_tokens, sum(output_tokens) AS output_tokens,
			sum(cache_read_tokens) AS cache_read_tokens, sum(cost_usd) AS cost_usd
		FROM side_requests WHERE ${selected}
		GROUP BY kind ORDER BY kind`);

	return {
		by_model: (workspace: string, sessions: readonly string[]) =>
			models.all(...usage_bindings(workspace, sessions)),
		totals: (workspace: string, session: string) =>
			totals.get(...usage_bindings(workspace, session))!,
		usage(
			workspace: string,
			sessions?: string | readonly string[],
		): UsageSummary {
			const scope = usage_bindings(workspace, sessions);
			const side = by_kind.all(...scope);

			return {
				totals: totals.get(...scope)!,
				...(side.length && { side }),
				tools: tools.all(...scope).map((t) => ({
					...t,
					avg_ms: Math.round(t.avg_ms),
				})),
			};
		},
	};
}
