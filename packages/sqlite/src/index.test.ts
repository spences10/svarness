import { expect, test } from 'vite-plus/test';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { apply_schema, open_database } from './index.ts';

test('open_database creates a private file under XDG_STATE_HOME with foreign keys and WAL', () => {
	const state = mkdtempSync(join(tmpdir(), 'svarness-sqlite-'));

	const previous = [
		process.env.XDG_STATE_HOME,
		process.env.SVARNESS_DB_PATH,
		process.env.XDG_CONFIG_HOME,
	];

	process.env.XDG_STATE_HOME = state;
	process.env.XDG_CONFIG_HOME = state;
	delete process.env.SVARNESS_DB_PATH;

	try {
		using db = open_database();
		const dir = join(state, 'svarness');
		expect(statSync(dir).mode & 0o777).toBe(0o700);
		expect(statSync(join(dir, 'state.db')).mode & 0o777).toBe(0o600);
		expect(db.prepare('PRAGMA foreign_keys').values()).toEqual([[1]]);
		expect(db.prepare('PRAGMA journal_mode').values()).toEqual([
			['wal'],
		]);
	} finally {
		if (previous[0] === undefined) delete process.env.XDG_STATE_HOME;
		else process.env.XDG_STATE_HOME = previous[0];

		if (previous[1] === undefined)
			delete process.env.SVARNESS_DB_PATH;
		else process.env.SVARNESS_DB_PATH = previous[1];

		if (previous[2] === undefined) delete process.env.XDG_CONFIG_HOME;
		else process.env.XDG_CONFIG_HOME = previous[2];
		rmSync(state, { recursive: true, force: true });
	}
});

test('SVARNESS_DB_PATH=:memory: opens an isolated in-memory database', () => {
	const previous = process.env.SVARNESS_DB_PATH;
	process.env.SVARNESS_DB_PATH = ':memory:';

	try {
		using a = open_database();
		using b = open_database();
		a.exec('CREATE TABLE t (x)');
		expect(() => b.prepare('SELECT * FROM t').all()).toThrow();
	} finally {
		if (previous === undefined) delete process.env.SVARNESS_DB_PATH;
		else process.env.SVARNESS_DB_PATH = previous;
	}
});

test('a failed commit rolls back and the same connection can nest transactions again', () => {
	using db = open_database(':memory:');
	db.exec(`
		CREATE TABLE parent (id INTEGER PRIMARY KEY);
		CREATE TABLE child (parent_id INTEGER REFERENCES parent(id) DEFERRABLE INITIALLY DEFERRED);
	`);
	const children = db.prepare('SELECT parent_id FROM child');

	const insert_child = db.transaction(() => {
		db.exec('INSERT INTO child VALUES (1)');
	});

	expect(insert_child).toThrow('FOREIGN KEY constraint failed');
	expect(children.values()).toEqual([]);

	db.transaction(() => {
		insert_child();
		db.exec('INSERT INTO parent VALUES (1)');
	})();
	expect(children.values()).toEqual([[1]]);
});

test('a throwing callback rolls back only its savepoint and allows another nested write', () => {
	using db = open_database(':memory:');
	db.exec('CREATE TABLE t (x)');

	const fail = db.transaction(() => {
		db.exec('INSERT INTO t VALUES (2)');
		throw new Error('cancel write');
	});

	const write = db.transaction(() =>
		db.exec('INSERT INTO t VALUES (3)'),
	);

	db.transaction(() => {
		db.exec('INSERT INTO t VALUES (1)');
		expect(fail).toThrow('cancel write');
		write();
	})();
	expect(db.prepare('SELECT x FROM t ORDER BY x').values()).toEqual([
		[1],
		[3],
	]);
});

test('apply_schema runs once, is idempotent at the same version and refuses another', () => {
	using db = open_database(':memory:');
	apply_schema(db, 'a', 1, 'CREATE TABLE a (x)');
	apply_schema(db, 'a', 1, 'CREATE TABLE a (x)');
	apply_schema(db, 'b', 3, 'CREATE TABLE b (x)');
	expect(
		db
			.prepare(
				'SELECT module, version FROM schema_versions ORDER BY 1',
			)
			.values(),
	).toEqual([
		['a', 1],
		['b', 3],
	]);
	expect(() =>
		apply_schema(db, 'a', 2, 'CREATE TABLE a (x)'),
	).toThrow('there is no migration to version 2');
});

test('apply_schema runs missing migrations in order and records the new version', () => {
	using db = open_database(':memory:');
	apply_schema(db, 'a', 1, 'CREATE TABLE a (x)');
	db.exec('INSERT INTO a VALUES (7)');

	const migrations = [
		{ version: 3, sql: 'ALTER TABLE a ADD COLUMN z DEFAULT 3' },
		{ version: 2, sql: 'ALTER TABLE a ADD COLUMN y DEFAULT 2' },
	];

	apply_schema(db, 'a', 3, 'CREATE TABLE a (x, y, z)', migrations);
	expect(db.prepare('SELECT x, y, z FROM a').values()).toEqual([
		[7, 2, 3],
	]);
	expect(
		db
			.prepare(
				"SELECT version FROM schema_versions WHERE module = 'a'",
			)
			.values(),
	).toEqual([[3]]);
});

test('apply_schema errors on a gap in the migrations and changes nothing', () => {
	using db = open_database(':memory:');
	apply_schema(db, 'a', 1, 'CREATE TABLE a (x)');
	expect(() =>
		apply_schema(db, 'a', 3, 'CREATE TABLE a (x)', [
			{ version: 3, sql: 'ALTER TABLE a ADD COLUMN z' },
		]),
	).toThrow('no migration to version 2');
	expect(
		db
			.prepare(
				"SELECT version FROM schema_versions WHERE module = 'a'",
			)
			.values(),
	).toEqual([[1]]);
	expect(db.prepare('PRAGMA table_info(a)').all()).toHaveLength(1);
});

test('apply_schema refuses a database from a newer build', () => {
	using db = open_database(':memory:');
	apply_schema(db, 'a', 5, 'CREATE TABLE a (x)');
	expect(() =>
		apply_schema(db, 'a', 4, 'CREATE TABLE a (x)'),
	).toThrow(
		'a schema is version 5, this build needs 4. This database was written by a newer svarness',
	);
});

test('a failing schema leaves nothing recorded', () => {
	using db = open_database(':memory:');
	expect(() =>
		apply_schema(db, 'a', 1, 'CREATE TABLE a (x); NOT SQL'),
	).toThrow();
	expect(
		db.prepare('SELECT count(*) FROM schema_versions').values(),
	).toEqual([[0]]);
	apply_schema(db, 'a', 1, 'CREATE TABLE a (x)');
});

test('a write waits for another process holding the write lock', async () => {
	const dir = mkdtempSync(join(tmpdir(), 'svarness-sqlite-'));
	const path = join(dir, 'state.db');

	try {
		using db = open_database(path);
		expect(db.prepare('PRAGMA busy_timeout').values()).toEqual([
			[5000],
		]);
		expect(db.prepare('PRAGMA synchronous').values()).toEqual([[1]]);
		db.exec('CREATE TABLE t (x)');

		// node:sqlite blocks the thread while it waits, so the lock holder
		// runs in another process.
		const holder = spawn(
			process.execPath,
			[
				'-e',
				`const { DatabaseSync } = require('node:sqlite');
const db = new DatabaseSync(process.argv[1]);
db.exec('BEGIN IMMEDIATE');
console.log('locked');
setTimeout(() => { db.exec('COMMIT'); }, 300);`,
				path,
			],
			{ stdio: ['ignore', 'pipe', 'inherit'] },
		);

		await once(holder.stdout, 'data');

		const started = performance.now();
		expect(() => db.exec('INSERT INTO t VALUES (1)')).not.toThrow();
		expect(performance.now() - started).toBeGreaterThan(100);
		expect(db.prepare('SELECT count(*) FROM t').values()).toEqual([
			[1],
		]);
		await once(holder, 'exit');
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});
