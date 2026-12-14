import type {
	SideRequest,
	Telemetry,
	ToolUsage,
	UsageSummary,
	UsageTotals,
} from '@svarness/domain';
import type { Database } from '@svarness/sqlite';
import { apply_schema, read_sql } from '@svarness/sqlite';
import { side_store } from './side.ts';
import { turn_store } from './turns.ts';

const telemetry_schema = read_sql(
	new URL('./schema.sql', import.meta.url),
);

const command_runs = read_sql(
	new URL('./migrations/002-command-runs.sql', import.meta.url),
);

const side_requests = read_sql(
	new URL('./migrations/003-side-requests.sql', import.meta.url),
);

export type TelemetryStore = ReturnType<typeof open_telemetry>;

export type ModelUsage = {
	provider: string | null;
	model: string | null;
	cache_write_tokens: number;
	cost_usd: number;
};

const totals_sql = `
	SELECT count(*) AS turns,
		coalesce(sum(requests), 0) AS requests,
		coalesce(sum(tools), 0) AS tools,
		coalesce(sum(tool_errors), 0) AS tool_errors,
		coalesce(sum(input_tokens), 0) AS input_tokens,
		coalesce(sum(output_tokens), 0) AS output_tokens,
		coalesce(sum(cache_read_tokens), 0) AS cache_read_tokens,
		coalesce(sum(cost_usd), 0) AS cost_usd,
		coalesce(sum(duration_ms), 0) AS duration_ms
	FROM turn_usage WHERE workspace = ?1 AND (?2 IS NULL OR session_id = ?2)`;

// History has no boundaries between requests in one assistant reply.
function single_request_reader(db: Database) {
	const saved = db.prepare<{
		started_at: number;
		ended_at: number;
		model: string | null;
		provider: string | null;
	}>(`SELECT started_at, ended_at, model, provider FROM model_requests
		WHERE workspace = ? AND session_id = ? AND turn_ordinal = ? LIMIT 2`);

	return (workspace: string, session: string, turn: number) => {
		const rows = saved.all(workspace, session, turn);

		return rows.length === 1 ? rows[0] : undefined;
	};
}

export function open_telemetry(db: Database) {
	apply_schema(db, 'telemetry', 3, telemetry_schema, [
		{ version: 2, sql: command_runs },
		{ version: 3, sql: side_requests },
	]);
	const side = side_store(db);
	const turns = turn_store(db);

	const usage_totals = db.prepare<
		UsageTotals,
		[string, string | null]
	>(totals_sql);

	// Only /usage needs this breakdown, not each live totals refresh.
	const models = db.prepare<ModelUsage, [string, string]>(`
		WITH sessions AS (SELECT value FROM json_each(?2)), requests AS (
			SELECT provider, model, cache_write_tokens, cost_usd FROM model_requests
			WHERE workspace = ?1 AND session_id IN sessions
			UNION ALL
			SELECT provider, model, cache_write_tokens, cost_usd FROM side_requests
			WHERE workspace = ?1 AND session_id IN sessions
		)
		SELECT provider, model, sum(cache_write_tokens) AS cache_write_tokens,
			sum(cost_usd) AS cost_usd
		FROM requests GROUP BY provider, model ORDER BY cost_usd DESC, provider, model`);

	const usage_tools = db.prepare<ToolUsage, [string, string | null]>(`
		SELECT name, count(*) AS calls, sum(is_error) AS errors,
			avg(ended_at - started_at) AS avg_ms
		FROM tool_calls
		WHERE workspace = ?1 AND (?2 IS NULL OR session_id = ?2)
		GROUP BY name ORDER BY calls DESC, name LIMIT 5`);

	return {
		// Idempotent: rows already stored for a turn are kept as they are.
		record(
			workspace: string,
			session_id: string,
			turn_ordinal: number,
			telemetry: Telemetry,
		): void {
			turns.record(workspace, session_id, turn_ordinal, telemetry);
		},
		only_request: single_request_reader(db),
		// A request made beside the conversation, for the session it was made in.
		record_side(
			workspace: string,
			session_id: string,
			request: SideRequest,
		): void {
			side.add(workspace, session_id, request);
		},
		by_model: (workspace: string, sessions: string[]) =>
			models.all(workspace, JSON.stringify(sessions)),
		// Totals and the five most-called tools; one session or the whole
		// workspace. Token and cost totals include side requests, which are
		// also listed by kind.
		usage(workspace: string, session_id?: string): UsageSummary {
			const scope = session_id ?? null;
			const by_kind = side.usage(workspace, scope);

			return {
				totals: side.fold(
					usage_totals.get(workspace, scope)!,
					by_kind,
				),
				...(by_kind.length && { side: by_kind }),
				tools: usage_tools
					.all(workspace, scope)
					.map((t) => ({ ...t, avg_ms: Math.round(t.avg_ms) })),
			};
		},
		// Drops every row of a session: its turns' requests, tool calls and
		// commands, and its side requests.
		remove_session(workspace: string, session_id: string): void {
			turns.forget(workspace, session_id, 0);
			side.remove(workspace, session_id);
		},
		// How many rows there are of each kind.
		counts: () => ({
			...turns.counts(),
			side_requests: side.count(),
		}),
		// Drops the telemetry of turns from_turn_ordinal and later.
		forget(
			workspace: string,
			session_id: string,
			from_turn_ordinal: number,
		): void {
			turns.forget(workspace, session_id, from_turn_ordinal);
		},
	};
}
