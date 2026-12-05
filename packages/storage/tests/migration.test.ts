import { Database } from 'bun:sqlite';
import { expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { migrate_schema } from '../src/schema';

function legacy_db(db: Database) {
	db.run(`
		CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
		CREATE TABLE sessions (
			workspace TEXT NOT NULL, id TEXT NOT NULL, title TEXT NOT NULL,
			updated INTEGER NOT NULL, transcript TEXT NOT NULL, PRIMARY KEY (workspace, id)
		);
		CREATE INDEX sessions_recent ON sessions(workspace, updated DESC);
		INSERT INTO settings VALUES ('theme', 'dark');
	`);
}

const transcript_rows = `SELECT s.workspace, t.ordinal, m.ordinal, m.role, m.text
	FROM sessions s JOIN turns t ON (s.workspace, s.id) = (t.workspace, t.session_id)
	JOIN messages m ON t.id = m.turn_id ORDER BY s.workspace, t.ordinal, m.ordinal`;
const search =
	'SELECT rowid FROM message_fts WHERE message_fts MATCH ? ORDER BY rowid';

// Comparing rowid matches (not content-table scans) checks the actual FTS index.
test('fresh schema enforces relationships and keeps the index in sync with inserts, edits and cascades', () => {
	using db = new Database(':memory:');
	migrate_schema(db);
	expect(db.query('PRAGMA user_version').values()).toEqual([[1]]);
	expect(db.query('PRAGMA foreign_keys').values()).toEqual([[1]]);
	db.run("INSERT INTO sessions VALUES ('w', 's', 'T', 99)");
	expect(() =>
		db.run("INSERT INTO turns VALUES (1, 'other', 's', 0)"),
	).toThrow();
	db.run("INSERT INTO turns VALUES (1, 'w', 's', 0)");
	expect(() =>
		db.run("INSERT INTO turns VALUES (2, 'w', 's', 0)"),
	).toThrow();
	expect(() =>
		db.run("INSERT INTO messages VALUES (7, 2, 0, 'user', 'orphan')"),
	).toThrow();
	db.run("INSERT INTO messages VALUES (7, 1, 0, 'user', 'before')");
	expect(() =>
		db.run(
			"INSERT INTO messages VALUES (8, 1, 0, 'user', 'duplicate')",
		),
	).toThrow();
	expect(db.query(search).values('before')).toEqual([[7]]);
	db.run("UPDATE messages SET id = 8, text = 'after' WHERE id = 7");
	expect(db.query(search).values('before')).toEqual([]);
	expect(db.query(search).values('after')).toEqual([[8]]);
	db.run("DELETE FROM sessions WHERE workspace = 'w' AND id = 's'");
	expect(db.query('SELECT id FROM turns').values()).toEqual([]);
	expect(db.query('SELECT id FROM messages').values()).toEqual([]);
	expect(db.query(search).values('after')).toEqual([]);
});

test('legacy migration preserves metadata and groups nonalternating transcripts in each workspace across reopens', () => {
	const dir = mkdtempSync(join(tmpdir(), 'sth-migration-'));
	const path = join(dir, 'legacy.db');
	try {
		const messages = [
			['assistant', 'leading'],
			['assistant', 'more'],
			['user', 'alone'],
			['user', 'next'],
			['assistant', 'answer'],
			['assistant', 'another\nline 🐕'],
		];
		{
			using db = new Database(path);
			legacy_db(db);
			db.prepare(
				"INSERT INTO sessions VALUES ('a', 'same', 'kept title', 12, ?)",
			).run(
				JSON.stringify(
					messages.map(([role, text]) => ({ role, text })),
				),
			);
			db.run(`INSERT INTO sessions VALUES ('b', 'same', 'B', 34, '[{"role":"user","text":"leading"}]'),
				('c', 'empty', 'C', 56, '[]')`);
		}
		type MessageKey = { id: number; turn_id: number };
		let ids: MessageKey[] | undefined;
		for (let i = 0; i < 2; i++) {
			using db = new Database(path);
			migrate_schema(db);
			expect(db.query('PRAGMA user_version').values()).toEqual([[1]]);
			expect(db.query('PRAGMA foreign_keys').values()).toEqual([[1]]);
			expect(db.query('SELECT * FROM settings').values()).toEqual([
				['theme', 'dark'],
			]);
			expect(
				db
					.query('SELECT * FROM sessions ORDER BY workspace')
					.values(),
			).toEqual([
				['a', 'same', 'kept title', 12],
				['b', 'same', 'B', 34],
				['c', 'empty', 'C', 56],
			]);
			expect(db.query(transcript_rows).values()).toEqual([
				['a', 0, 0, ...messages[0]],
				['a', 0, 1, ...messages[1]],
				['a', 1, 0, ...messages[2]],
				['a', 2, 0, ...messages[3]],
				['a', 2, 1, ...messages[4]],
				['a', 2, 2, ...messages[5]],
				['b', 0, 0, 'user', 'leading'],
			]);
			expect(db.query('SELECT COUNT(*) FROM turns').values()).toEqual(
				[[4]],
			);
			expect(db.query(search).values('leading')).toEqual(
				db
					.query(
						"SELECT id FROM messages WHERE text = 'leading' ORDER BY id",
					)
					.values(),
			);
			const current_ids = db
				.query<MessageKey, []>(
					'SELECT id, turn_id FROM messages ORDER BY id',
				)
				.all();
			if (ids) expect(current_ids).toEqual(ids);
			ids = current_ids;
		}
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

for (const malformed of [
	'{',
	'{}',
	'[null]',
	'[{"role":"tool","text":"bad"}]',
	'[{"role":"user","text":3}]',
]) {
	test(`malformed legacy transcript (${malformed}) rolls back the entire migration`, () => {
		using db = new Database(':memory:');
		legacy_db(db);
		db.run(
			`INSERT INTO sessions VALUES ('w', 'ok', 'title', 12, '[{"role":"user","text":"good"}]')`,
		);
		db.prepare(
			"INSERT INTO sessions VALUES ('w', 'bad', 'later', 13, ?)",
		).run(malformed);
		const schema = db.query('SELECT * FROM sqlite_schema').values();
		const snapshots = db
			.query('SELECT * FROM sessions ORDER BY id')
			.values();
		expect(() => migrate_schema(db)).toThrow(
			/Invalid legacy transcript/,
		);
		expect(db.query('SELECT * FROM sqlite_schema').values()).toEqual(
			schema,
		);
		expect(
			db.query('SELECT * FROM sessions ORDER BY id').values(),
		).toEqual(snapshots);
		expect(db.query('SELECT * FROM settings').values()).toEqual([
			['theme', 'dark'],
		]);
		expect(db.query('PRAGMA user_version').values()).toEqual([[0]]);
	});
}

test('a newer version is refused without touching the database', () => {
	using db = new Database(':memory:');
	db.run(
		"CREATE TABLE future (entry TEXT); INSERT INTO future VALUES ('keep'); PRAGMA user_version = 2;",
	);
	const schema = db.query('SELECT * FROM sqlite_schema').values();
	expect(() => migrate_schema(db)).toThrow(/version 2/);
	expect(db.query('PRAGMA user_version').values()).toEqual([[2]]);
	expect(db.query('SELECT * FROM sqlite_schema').values()).toEqual(
		schema,
	);
	expect(db.query('SELECT * FROM future').values()).toEqual([
		['keep'],
	]);
});
