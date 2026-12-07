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

		if (file !== ':memory:') {
			// Concurrent svarness sessions share one file: wait up to 5 s for
			// another writer instead of failing with "database is locked".
			// NORMAL is crash-safe in WAL mode and skips a sync per commit.
			db.run('PRAGMA journal_mode = WAL');
			db.run('PRAGMA busy_timeout = 5000');
			db.run('PRAGMA synchronous = NORMAL');
		}

		return db;
	} catch (error) {
		db.close();
		throw error;
	}
}

export type Migration = { version: number; sql: string };

// Brings a module's tables to `version`. A new database gets `sql`, the full
// current schema. An older one runs each migration newer than its recorded
// version, in order and in one transaction, then records `version`. Each
// migration upgrades from the version before its own, so the list must cover
// every step. A database from a newer build is refused.
export function apply_schema(
	db: Database,
	module: string,
	version: number,
	sql: string,
	migrations: readonly Migration[] = [],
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
		} else if (found > version) {
			throw new Error(
				`${module} schema is version ${found}, this build needs ${version}. This database was written by a newer svarness; upgrade svarness.`,
			);
		} else if (found < version) {
			const steps = migrations
				.filter((m) => m.version > found && m.version <= version)
				.sort((a, b) => a.version - b.version);

			for (let v = found + 1; v <= version; v++) {
				if (steps[v - found - 1]?.version !== v)
					throw new Error(
						`${module} schema is version ${found}, this build needs ${version}, and there is no migration to version ${v}. Delete ${db.filename} to start fresh.`,
					);
			}

			for (const step of steps) db.run(step.sql);
			db.run(
				'UPDATE schema_versions SET version = ? WHERE module = ?',
				[version, module],
			);
		}
	}).immediate();
}
