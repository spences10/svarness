import type { CommandRecord, Telemetry } from '@svarness/domain';
import type { Database } from '@svarness/sqlite';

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

// The rows of a turn: its requests, tool calls and commands.
export function turn_store(db: Database) {
	const commands = command_store(db);

	const add_request = db.prepare(`INSERT OR IGNORE INTO model_requests
		(workspace, session_id, turn_ordinal, ordinal, provider, model, started_at, ended_at,
		stop_reason, input_tokens, output_tokens, cache_read_tokens, cache_write_tokens, cost_usd, error)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);

	const add_tool = db.prepare(`INSERT OR IGNORE INTO tool_calls
		(workspace, session_id, turn_ordinal, ordinal, call_id, name, started_at, ended_at, is_error, result_bytes)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);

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

	const count = (table: string) =>
		db
			.prepare<{ n: number }, []>(
				`SELECT count(*) AS n FROM ${table}`,
			)
			.get()!.n;

	return {
		record: write,
		forget: drop,
		counts: () => ({
			requests: count('model_requests'),
			tools: count('tool_calls'),
			commands: count('command_runs'),
		}),
	};
}
