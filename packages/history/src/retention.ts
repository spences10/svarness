import type { Database } from '@svarness/sqlite';

// A session, by the workspace it was saved in and its id.
export type SessionRef = { workspace: string; id: string };

const ms_per_day = 24 * 60 * 60 * 1000;

// pins_json is NULL, '' or '[]' when no widget is pinned.
const unpinned = (alias: 's' | 'a') =>
	`(${alias}.pins_json IS NULL OR ${alias}.pins_json IN ('', '[]'))`;

const same = (a: SessionRef, b: SessionRef) =>
	a.workspace === b.workspace && a.id === b.id;

// `keep`, and the coordinator of each of those that is an agent.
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

// The coordinator sessions not saved for `days` days, with their agents,
// except `keep` and the coordinators of the agents in it. A coordinator is
// also kept if it or any of its agents has a pinned widget, or if an agent
// was saved inside the window and may still be running. Nothing for 0 days
// or any value that is not a positive number.
export function expired_sessions(
	db: Database,
	days: number,
	now: number,
	keep: readonly SessionRef[] = [],
): SessionRef[] {
	if (!(days > 0)) return [];

	const stale = db.prepare<SessionRef, [number]>(`
		SELECT s.workspace, s.id FROM sessions s
		WHERE s.agent_of IS NULL AND s.updated < ?1 AND ${unpinned('s')}
			AND NOT EXISTS (
				SELECT 1 FROM sessions a
				WHERE a.workspace = s.workspace AND a.agent_of = s.id
					AND (a.updated >= ?1 OR NOT ${unpinned('a')})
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

// A parsed message part: a change keeps its file's contents for /undo.
type StoredParts = {
	changes?: { before?: unknown; after?: unknown }[];
};

// Drops the contents of the changes in a message's parts, so they read as
// ones too large to keep. Undefined when there were none.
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

// Drops the diffs kept for /undo from sessions not saved for `days` days,
// except `keep` and pinned ones; the sessions stay. Returns how many
// messages changed. Nothing for 0 days.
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
			WHERE m.parts_json LIKE '%"changes"%' AND s.updated < ? AND ${unpinned('s')}`,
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

// How many sessions, turns and messages there are.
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
