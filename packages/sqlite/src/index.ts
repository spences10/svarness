import { Database } from 'bun:sqlite';
import {
	closeSync,
	constants,
	fchmodSync,
	fstatSync,
	mkdirSync,
	openSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

// Where svarness keeps its files: ${XDG_STATE_HOME:-~/.local/state}/svarness.
export const state_dir = () =>
	join(
		process.env.XDG_STATE_HOME || join(homedir(), '.local', 'state'),
		'svarness',
	);

function database_path(path: string | undefined) {
	if (path === ':memory:') return path;
	const file = resolve(path ?? join(state_dir(), 'state.db'));
	mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
	// SQLite's creation mode depends on the caller's umask. Create privately before opening it.
	const fd = openSync(
		file,
		constants.O_CREAT |
			constants.O_RDWR |
			constants.O_NOFOLLOW |
			constants.O_NONBLOCK,
		0o600,
	);
	try {
		if (!fstatSync(fd).isFile())
			throw new Error('Database must be a regular file');
		fchmodSync(fd, 0o600);
	} finally {
		closeSync(fd);
	}
	return file;
}

export function open_database(
	path = process.env.SVARNESS_DB_PATH || undefined,
): Database {
	const file = database_path(path);
	const db = new Database(file);
	try {
		db.run('PRAGMA foreign_keys = ON');
		if (file !== ':memory:') db.run('PRAGMA journal_mode = WAL');
		return db;
	} catch (error) {
		db.close();
		throw error;
	}
}

// Runs `sql` once per module and records its version. A database written by
// another version of the module is refused rather than migrated.
export function apply_schema(
	db: Database,
	module: string,
	version: number,
	sql: string,
): void {
	db.run(
		'CREATE TABLE IF NOT EXISTS schema_versions (module TEXT PRIMARY KEY, version INTEGER NOT NULL)',
	);
	const read = db.prepare<{ version: number }, [string]>(
		'SELECT version FROM schema_versions WHERE module = ?',
	);
	db.transaction(() => {
		// Read under the write lock: another opener may have applied it first.
		const found = read.get(module)?.version;
		if (found === undefined) {
			db.run(sql);
			db.run(
				'INSERT INTO schema_versions (module, version) VALUES (?, ?)',
				[module, version],
			);
		} else if (found !== version) {
			throw new Error(
				`${module} schema is version ${found}, this build needs ${version}. Delete ${db.filename} to start fresh.`,
			);
		}
	}).immediate();
}
