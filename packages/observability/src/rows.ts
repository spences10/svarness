import type { Database } from '@svarness/sqlite';
import type { EventColumns } from './columns.ts';

export type Where = { workspace: string; session_id: string };

// An event with its place in the log.
export type LoggedEvent = Where &
	EventColumns & {
		turn_id: string;
		turn_ordinal: number;
		sequence: number;
	};

const insert_sql = `INSERT INTO events
	(workspace, session_id, turn_id, turn_ordinal, sequence, ts, type, provider, model,
	payload_json, truncated, call_id, tool_name, is_error, error_text, exit_code,
	duration_ms, input_tokens, output_tokens, cache_read_tokens, cache_write_tokens, cost_usd)
	VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;

// Writes events, all of a call in one transaction: either every row is
// stored or none.
export function row_writer(db: Database) {
	const insert = db.prepare(insert_sql);

	return db.transaction((rows: readonly LoggedEvent[]) => {
		for (const r of rows)
			insert.run(
				r.workspace,
				r.session_id,
				r.turn_id,
				r.turn_ordinal,
				r.sequence,
				r.ts,
				r.type,
				r.provider,
				r.model,
				r.payload_json,
				r.truncated,
				r.call_id,
				r.tool_name,
				r.is_error,
				r.error_text,
				r.exit_code,
				r.duration_ms,
				r.input_tokens,
				r.output_tokens,
				r.cache_read_tokens,
				r.cache_write_tokens,
				r.cost_usd,
			);
	});
}

// What an eval attempt's session is labelled with.
export type EvalLabel = {
	session_id: string;
	eval_run_id: string;
	suite: string;
	case_name: string;
	attempt: number;
	model: string;
};

// Writes the label of a session, replacing an earlier one.
export function label_writer(db: Database, now: () => number) {
	const insert = db.prepare(`INSERT OR REPLACE INTO eval_runs
		(session_id, eval_run_id, suite, case_name, attempt, model, started_at)
		VALUES (?, ?, ?, ?, ?, ?, ?)`);

	return (l: EvalLabel) =>
		insert.run(
			l.session_id,
			l.eval_run_id,
			l.suite,
			l.case_name,
			l.attempt,
			l.model,
			now(),
		);
}

// The newest run of a turn recorded for a prompt, and the sequence its next
// row takes. A rewound prompt sent again has two runs; the newest is the
// one that is current.
export function run_finder(db: Database) {
	const find = db.prepare<
		{ turn_id: string; next: number },
		[string, string, number]
	>(`SELECT turn_id, max(sequence) + 1 AS next FROM events
		WHERE workspace = ? AND session_id = ? AND turn_ordinal = ?
		GROUP BY turn_id ORDER BY max(id) DESC LIMIT 1`);

	return (where: Where, turn_ordinal: number) =>
		find.get(where.workspace, where.session_id, turn_ordinal);
}
