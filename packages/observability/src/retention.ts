import type { Database } from '@svarness/sqlite';

const day_ms = 24 * 60 * 60 * 1000;

export const event_count = (db: Database) =>
	db
		.prepare<{ n: number }, []>('SELECT count(*) AS n FROM events')
		.get()!.n;

// Deletes events older than `days` (none when `days` is 0), then all but
// the newest `events`. Returns how many rows went.
export function pruner(
	db: Database,
	days: number,
	events: number,
	now: () => number,
) {
	const drop_old = db.prepare('DELETE FROM events WHERE ts < ?');

	// A run can straddle the cutoff. Keep its label until its last event
	// expires so its surviving requests never look like live sessions.
	const drop_labels =
		db.prepare(`DELETE FROM eval_runs WHERE started_at < ?
		AND session_id NOT IN (SELECT session_id FROM events)`);

	const drop_excess = db.prepare(`DELETE FROM events WHERE id <= (
		SELECT id FROM events ORDER BY id DESC LIMIT 1 OFFSET ?)`);

	return (): number => {
		const before = event_count(db);

		db.transaction(() => {
			if (days > 0) {
				drop_old.run(now() - days * day_ms);
				drop_labels.run(now() - days * day_ms);
			}

			drop_excess.run(events);
		})();

		return before - event_count(db);
	};
}
