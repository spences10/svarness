import { Database } from 'bun:sqlite';
import { expect, test } from 'bun:test';
import { apply_schema } from './schema';

const search =
	'SELECT rowid FROM message_fts WHERE message_fts MATCH ? ORDER BY rowid';

// Comparing rowid matches (not content-table scans) checks the actual FTS index.
test('fresh schema enforces relationships and keeps the index in sync with inserts, edits and cascades', () => {
	using db = new Database(':memory:');
	apply_schema(db);
	expect(db.query('PRAGMA user_version').values()).toEqual([[2]]);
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

test('a newer version is refused without touching the database', () => {
	using db = new Database(':memory:');
	db.run(
		"CREATE TABLE future (entry TEXT); INSERT INTO future VALUES ('keep'); PRAGMA user_version = 3;",
	);
	const schema = db.query('SELECT * FROM sqlite_schema').values();
	expect(() => apply_schema(db)).toThrow(/version 3/);
	expect(db.query('PRAGMA user_version').values()).toEqual([[3]]);
	expect(db.query('SELECT * FROM sqlite_schema').values()).toEqual(
		schema,
	);
	expect(db.query('SELECT * FROM future').values()).toEqual([
		['keep'],
	]);
});
