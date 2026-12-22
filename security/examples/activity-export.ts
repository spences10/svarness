import { DatabaseSync } from 'node:sqlite';

const [file, start, end] = process.argv.slice(2);
const from = Number(start);
const to = Number(end);

if (
	!file ||
	!start ||
	!end ||
	!Number.isSafeInteger(from) ||
	!Number.isSafeInteger(to) ||
	from >= to
)
	throw new Error(
		'Usage: node activity-export.ts DATABASE FROM_MS TO_MS',
	);

const db = new DatabaseSync(file, { readOnly: true });

try {
	const query = db.prepare(`
		SELECT dense_rank() OVER (ORDER BY workspace, session_id) AS session,
			dense_rank() OVER (ORDER BY workspace, session_id, turn_id) AS turn,
			sequence, ts AS ended_ms,
			CASE WHEN typeof(duration_ms) = 'integer' THEN duration_ms END AS duration_ms,
			CASE type WHEN 'request' THEN 'request' ELSE 'tool_end' END AS event,
			CASE tool_scope WHEN 'nested' THEN 'nested' WHEN 'direct' THEN 'direct' END AS scope,
			CASE is_error WHEN 1 THEN 'error' WHEN 0 THEN 'ok' ELSE 'unknown' END AS result
		FROM events
		WHERE ts >= ? AND ts < ? AND type IN ('request', 'tool_end')
			AND typeof(ts) = 'integer' AND typeof(sequence) = 'integer'
		ORDER BY ts, id`);

	for (const row of query.iterate(from, to))
		console.log(JSON.stringify(row));
} finally {
	db.close();
}
