import { apply_schema, type Database } from '@svarness/sqlite';

export type SavedDraft = {
	kind: 'draft' | 'snippet';
	name: string;
	text: string;
	caret: number;
};

// Explicit saves have a workspace lifetime, independent of session retention.
export function draft_library(db: Database, workspace: string) {
	apply_schema(
		db,
		'composer',
		1,
		`CREATE TABLE composer_library (
		workspace TEXT NOT NULL, kind TEXT NOT NULL, name TEXT NOT NULL,
		text TEXT NOT NULL, caret INTEGER NOT NULL, updated INTEGER NOT NULL,
		PRIMARY KEY (workspace, kind, name)
	)`,
	);

	const list =
		db.prepare<SavedDraft>(`SELECT kind, name, text, caret FROM composer_library
		WHERE workspace = ? ORDER BY updated DESC, name`);

	const save =
		db.prepare(`INSERT INTO composer_library (workspace, kind, name, text, caret, updated)
		VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(workspace, kind, name)
		DO UPDATE SET text=excluded.text, caret=excluded.caret, updated=excluded.updated`);

	const remove = db.prepare(
		'DELETE FROM composer_library WHERE workspace = ? AND kind = ? AND name = ?',
	);

	return {
		list: () => list.all(workspace),
		save({ kind, name, text, caret }: SavedDraft) {
			save.run(workspace, kind, name, text, caret, Date.now());
		},
		remove({ kind, name }: SavedDraft) {
			remove.run(workspace, kind, name);
		},
	};
}
