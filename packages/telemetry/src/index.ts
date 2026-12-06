// Inlined as text, so the schema ships inside a bundle.
import schema from './schema.sql' with { type: 'text' };
import type { CommandRecord, Telemetry } from '@svarness/core';
import { apply_schema } from '@svarness/sqlite';
import type { Database } from 'bun:sqlite';
import command_runs from './migrations/002-command-runs.sql' with { type: 'text' };

export type Usage = {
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

export type TelemetryStore = ReturnType<typeof open_telemetry>;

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

// The command rows of a turn: the command, how it ended and when.
function command_store(db: Database) {
	const add = db.prepare(`INSERT OR IGNORE INTO command_runs
		(workspace, session_id, turn_ordinal, ordinal, command, status, exit_code, started_at, ended_at)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`);

	const forget = db.prepare(
		'DELETE FROM command_runs WHERE workspace = ? AND session_id = ? AND turn_ordinal >= ?',
	);

	return {
		add(where: [string, string, number], runs: CommandRecord[] = []) {
			runs.forEach((c, i) =>
				add.run(
					...where,
					i,
					c.command,
					c.status,
					c.exit_code,
					c.started_at,
					c.ended_at,
				),
			);
		},
		forget: (workspace: string, session_id: string, from: number) =>
			forget.run(workspace, session_id, from),
	};
}

export function open_telemetry(db: Database) {
	apply_schema(db, 'telemetry', 2, schema, [
		{ version: 2, sql: command_runs },
	]);
	const commands = command_store(db);

	const add_request = db.prepare(`INSERT OR IGNORE INTO model_requests
		(workspace, session_id, turn_ordinal, ordinal, provider, model, started_at, ended_at,
		stop_reason, input_tokens, output_tokens, cache_read_tokens, cache_write_tokens, cost_usd, error)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);

	const add_tool = db.prepare(`INSERT OR IGNORE INTO tool_calls
		(workspace, session_id, turn_ordinal, ordinal, call_id, name, started_at, ended_at, is_error, result_bytes)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);

	const usage_totals = db.prepare<Usage, [string, string | null]>(
		totals_sql,
	);

	const usage_tools = db.prepare<ToolUsage, [string, string | null]>(`
		SELECT name, count(*) AS calls, sum(is_error) AS errors,
			avg(ended_at - started_at) AS avg_ms
		FROM tool_calls
		WHERE workspace = ?1 AND (?2 IS NULL OR session_id = ?2)
		GROUP BY name ORDER BY calls DESC, name LIMIT 5`);

	const forget_requests = db.prepare(
		'DELETE FROM model_requests WHERE workspace = ? AND session_id = ? AND turn_ordinal >= ?',
	);

	const forget_tools = db.prepare(
		'DELETE FROM tool_calls WHERE workspace = ? AND session_id = ? AND turn_ordinal >= ?',
	);

	const write = db.transaction(
		(
			workspace: string,
			session_id: string,
			turn_ordinal: number,
			telemetry: Telemetry,
		) => {
			telemetry.requests.forEach((r, i) =>
				add_request.run(
					workspace,
					session_id,
					turn_ordinal,
					i,
					r.provider ?? null,
					r.model ?? null,
					r.started_at,
					r.ended_at,
					r.stop_reason ?? null,
					r.input_tokens,
					r.output_tokens,
					r.cache_read_tokens,
					r.cache_write_tokens,
					r.cost_usd,
					r.error ?? null,
				),
			);
			telemetry.tools.forEach((c, i) =>
				add_tool.run(
					workspace,
					session_id,
					turn_ordinal,
					i,
					c.call_id,
					c.name,
					c.started_at,
					c.ended_at,
					c.is_error ? 1 : 0,
					c.result_bytes,
				),
			);
			commands.add(
				[workspace, session_id, turn_ordinal],
				telemetry.commands,
			);
		},
	);

	const drop = db.transaction(
		(workspace: string, session_id: string, from: number) => {
			forget_requests.run(workspace, session_id, from);
			forget_tools.run(workspace, session_id, from);
			commands.forget(workspace, session_id, from);
		},
	);

	return {
		// Idempotent: rows already stored for a turn are kept as they are.
		record(
			workspace: string,
			session_id: string,
			turn_ordinal: number,
			telemetry: Telemetry,
		): void {
			write(workspace, session_id, turn_ordinal, telemetry);
		},
		// Totals and the five most-called tools; one session or the whole workspace.
		usage(
			workspace: string,
			session_id?: string,
		): { totals: Usage; tools: ToolUsage[] } {
			const scope = session_id ?? null;

			return {
				totals: usage_totals.get(workspace, scope)!,
				tools: usage_tools
					.all(workspace, scope)
					.map((t) => ({ ...t, avg_ms: Math.round(t.avg_ms) })),
			};
		},
		// Drops the telemetry of turns from_turn_ordinal and later.
		forget(
			workspace: string,
			session_id: string,
			from_turn_ordinal: number,
		): void {
			drop(workspace, session_id, from_turn_ordinal);
		},
	};
}
