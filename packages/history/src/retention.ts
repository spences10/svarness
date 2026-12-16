import type { Database } from '@svarness/sqlite';

export type SessionRef = { workspace: string; id: string };

const ms_per_day = 24 * 60 * 60 * 1000;

const unpinned = `(s.pins_json IS NULL OR s.pins_json IN ('', '[]'))`;

const same = (a: SessionRef, b: SessionRef) =>
	a.workspace === b.workspace && a.id === b.id;

function spared(db: Database, keep: readonly SessionRef[]) {
	const coordinator = db.prepare<
		{ agent_of: string | null },
		[string, string]
	>('SELECT agent_of FROM sessions WHERE workspace = ? AND id = ?');

	return keep.flatMap((k) => {
		const parent = coordinator.get(k.workspace, k.id)?.agent_of;

		return parent ? [k, { workspace: k.workspace, id: parent }] : [k];
	});
}

export function expired_sessions(
	db: Database,
	days: number,
	now: number,
	keep: readonly SessionRef[] = [],
): SessionRef[] {
	if (!(days > 0)) return [];

	const stale = db.prepare<SessionRef, [number]>(`
		SELECT s.workspace, s.id FROM sessions s
		WHERE s.agent_of IS NULL AND s.updated < ?1 AND ${unpinned}
			AND NOT EXISTS (
				SELECT 1 FROM sessions a
				WHERE a.workspace = s.workspace AND a.agent_of = s.id AND a.updated >= ?1
			)`);

	const agents = db.prepare<SessionRef, [string, string]>(
		'SELECT workspace, id FROM sessions WHERE workspace = ? AND agent_of = ?',
	);

	const kept = spared(db, keep);

	return stale
		.all(now - days * ms_per_day)
		.filter((s) => !kept.some((k) => same(k, s)))
		.flatMap((s) => [s, ...agents.all(s.workspace, s.id)]);
}

type StoredParts = {
	changes?: { before?: unknown; after?: unknown }[];
};

export function without_undo_data(json: string): string | undefined {
	const parts: StoredParts = JSON.parse(json);
	let changed = false;

	for (const change of parts.changes ?? []) {
		if (change.after === undefined) continue;
		delete change.before;
		delete change.after;
		changed = true;
	}

	return changed ? JSON.stringify(parts) : undefined;
}

export function trim_undo_data(
	db: Database,
	days: number,
	now: number,
	keep: readonly SessionRef[] = [],
): number {
	if (!(days > 0)) return 0;

	const rows = db
		.prepare<
			{
				id: number;
				parts_json: string;
				workspace: string;
				session: string;
			},
			[number]
		>(
			`SELECT m.id, m.parts_json, t.workspace, t.session_id AS session
			FROM messages m
			JOIN turns t ON t.id = m.turn_id
			JOIN sessions s ON s.workspace = t.workspace AND s.id = t.session_id
			WHERE m.parts_json LIKE '%"changes"%' AND s.updated < ? AND ${unpinned}`,
		)
		.all(now - days * ms_per_day);

	const write = db.prepare(
		'UPDATE messages SET parts_json = ? WHERE id = ?',
	);

	const kept = spared(db, keep);
	let trimmed = 0;

	for (const row of rows) {
		const owner = { workspace: row.workspace, id: row.session };

		const json = kept.some((k) => same(k, owner))
			? undefined
			: without_undo_data(row.parts_json);

		if (json === undefined) continue;
		write.run(json, row.id);
		trimmed++;
	}

	return trimmed;
}

export function history_counts(db: Database) {
	const count = (table: string) =>
		db
			.prepare<{ n: number }, []>(
				`SELECT count(*) AS n FROM ${table}`,
			)
			.get()!.n;

	return {
		sessions: count('sessions'),
		turns: count('turns'),
		messages: count('messages'),
	};
}
