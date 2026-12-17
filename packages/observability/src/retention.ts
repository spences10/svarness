import type { Database } from '@svarness/sqlite';

const day_ms = 24 * 60 * 60 * 1000;

export const event_count = (db: Database) =>
	db
		.prepare<{ n: number }, []>('SELECT count(*) AS n FROM events')
		.get()!.n;

export function pruner(
	db: Database,
	days: number,
	events: number,
	now: () => number,
) {
	const drop_old_mail = db.prepare(
		'DELETE FROM message_deliveries WHERE updated_at < ?',
	);

	const drop_excess_mail =
		db.prepare(`DELETE FROM message_deliveries WHERE rowid IN (
		SELECT rowid FROM message_deliveries ORDER BY updated_at DESC, rowid DESC LIMIT -1 OFFSET ?)`);

	const drop_old = db.prepare('DELETE FROM events WHERE ts < ?');

	const drop_labels =
		db.prepare(`DELETE FROM eval_runs WHERE started_at < ?
		AND session_id NOT IN (SELECT session_id FROM events)`);

	const drop_excess = db.prepare(`DELETE FROM events WHERE id <= (
		SELECT id FROM events ORDER BY id DESC LIMIT 1 OFFSET ?)`);

	return (): number => {
		const before = event_count(db);

		db.transaction(() => {
			if (days > 0) {
				const cutoff = now() - days * day_ms;
				drop_old.run(cutoff);
				drop_old_mail.run(cutoff);
				drop_labels.run(cutoff);
			}

			drop_excess.run(events);
			drop_excess_mail.run(events);
		})();

		return before - event_count(db);
	};
}
