import type { Database } from '@svarness/sqlite';
import { apply_schema, read_sql } from '@svarness/sqlite';
import { side_store } from './side.ts';
import { turn_store } from './turns.ts';
import { usage_reader } from './usage.ts';

export type { UsageReport } from './usage.ts';

const telemetry_schema = read_sql(
	new URL('./schema.sql', import.meta.url),
);

const command_runs = read_sql(
	new URL('./migrations/002-command-runs.sql', import.meta.url),
);

const side_requests = read_sql(
	new URL('./migrations/003-side-requests.sql', import.meta.url),
);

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

	return {
		usage: usage_reader(db),
		record: turns.record,
		forget: turns.forget,
		only_request: single_request_reader(db),
		record_side: side.add,
		remove_session(workspace: string, session_id: string): void {
			turns.forget(workspace, session_id, 0);
			side.remove(workspace, session_id);
		},
		counts: () => ({
			...turns.counts(),
			side_requests: side.count(),
		}),
	};
}
