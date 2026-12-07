import type { Database } from 'bun:sqlite';
import type { EventColumns } from './columns';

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
