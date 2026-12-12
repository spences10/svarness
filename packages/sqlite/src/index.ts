import {
	closeSync,
	constants,
	fchmodSync,
	fstatSync,
	statSync,
	mkdirSync,
	openSync,
	readFileSync,
} from 'node:fs';
import { dirname, resolve } from 'node:path';
import {
	DatabaseSync,
	type SQLInputValue,
	type StatementSync,
} from 'node:sqlite';
import { database_location } from './location.ts';

// What a statement takes: a list of positional values, or one object of
// named ones ($name).
type Args<Params> = Params extends unknown[] ? Params : [Params];

export type Statement<Row = unknown, Params = unknown[]> = {
	// The first row, or undefined when there is none.
	get(...params: Args<Params>): Row | undefined;
	all(...params: Args<Params>): Row[];
	// Rows as arrays of column values.
	values(...params: Args<Params>): unknown[][];
	// Rows changed, and the rowid of the last row inserted.
	run(...params: Args<Params>): {
		changes: number;
		rowid: number;
	};
};

// The one database type svarness code uses. It wraps node:sqlite, so no
// other package imports the driver.
export type Database = {
	readonly filename: string;
	// Runs SQL that takes no parameters, possibly several statements.
	exec(sql: string): void;
	prepare<Row = unknown, Params = unknown[]>(
		sql: string,
	): Statement<Row, Params>;
	// Wraps `fn` in BEGIN ... COMMIT, ROLLBACK when it throws. Inside another
	// transaction it is a savepoint. `immediate` takes the write lock at
	// BEGIN, so what `fn` reads cannot change before it writes.
	transaction<A extends unknown[], R>(
		fn: (...args: A) => R,
		mode?: 'deferred' | 'immediate',
	): (...args: A) => R;
	close(): void;
	[Symbol.dispose](): void;
};

function wrap_statement<Row, Params>(
	statement: StatementSync,
): Statement<Row, Params> {
	// Statement types the params per call site; node:sqlite takes them as
	// one list of values, or one object of named ones.
	const bind = (params: unknown[]): SQLInputValue[] =>
		// SAFETY: the caller's Params type is the statement's own parameters.
		params as SQLInputValue[];

	return {
		get: (...params) => {
			const row: unknown = statement.get(...bind(params));

			// SAFETY: Row is the caller's declaration of the selected columns.
			return row as Row | undefined;
		},
		all: (...params) => {
			const rows: unknown = statement.all(...bind(params));

			// SAFETY: Row is the caller's declaration of the selected columns.
			return rows as Row[];
		},
		values(...params) {
			statement.setReturnArrays(true);

			try {
				const rows: unknown = statement.all(...bind(params));

				// SAFETY: with return arrays on, every row is an array of columns.
				return rows as unknown[][];
			} finally {
				statement.setReturnArrays(false);
			}
		},
		run(...params) {
			const result = statement.run(...bind(params));

			return {
				changes: Number(result.changes),
				rowid: Number(result.lastInsertRowid),
			};
		},
	};
}

const begin = {
	deferred: 'BEGIN',
	immediate: 'BEGIN IMMEDIATE',
};

function wrap_database(
	raw: DatabaseSync,
	filename: string,
): Database {
	let depth = 0;

	return {
		filename,
		exec: (sql) => {
			raw.exec(sql);
		},
		prepare: (sql) => wrap_statement(raw.prepare(sql)),
		transaction:
			(fn, mode = 'deferred') =>
			(...args) => {
				const nested = depth > 0;
				const name = `svarness_${depth}`;
				raw.exec(nested ? `SAVEPOINT ${name}` : begin[mode]);
				depth++;

				try {
					const result = fn(...args);
					raw.exec(nested ? `RELEASE ${name}` : 'COMMIT');

					return result;
				} catch (error) {
					if (raw.isTransaction) {
						raw.exec(
							nested
								? `ROLLBACK TO ${name}; RELEASE ${name}`
								: 'ROLLBACK',
						);
					}

					throw error;
				} finally {
					depth--;
				}
			},
		close: () => {
			raw.close();
		},
		[Symbol.dispose]: () => {
			if (raw.isOpen) raw.close();
		},
	};
}

export {
	absolute_database_path,
	config_file,
	database_location,
	save_database_path,
	saved_database_path,
	state_dir,
	type DatabaseLocation,
	type DatabaseSource,
} from './location.ts';

function database_path(path: string | undefined) {
	if (path === ':memory:') return path;
	const file = resolve(path ?? database_location().path);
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
	path = database_location().path,
): Database {
	const file = database_path(path);
	const db = wrap_database(new DatabaseSync(file), file);

	try {
		db.exec('PRAGMA foreign_keys = ON');

		if (file !== ':memory:') {
			// Concurrent svarness sessions share one file: wait up to 5 s for
			// another writer instead of failing with "database is locked".
			// NORMAL is crash-safe in WAL mode and skips a sync per commit.
			db.exec('PRAGMA journal_mode = WAL');
			db.exec('PRAGMA busy_timeout = 5000');
			db.exec('PRAGMA synchronous = NORMAL');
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
	db.exec(
		'CREATE TABLE IF NOT EXISTS schema_versions (module TEXT PRIMARY KEY, version INTEGER NOT NULL)',
	);

	const read = db.prepare<{ version: number }, [string]>(
		'SELECT version FROM schema_versions WHERE module = ?',
	);

	const apply = db.transaction(() => {
		// Read under the write lock: another opener may have applied it first.
		const found = read.get(module)?.version;

		if (found === undefined) {
			db.exec(sql);
			db.prepare(
				'INSERT INTO schema_versions (module, version) VALUES (?, ?)',
			).run(module, version);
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

			for (const step of steps) db.exec(step.sql);
			db.prepare(
				'UPDATE schema_versions SET version = ? WHERE module = ?',
			).run(version, module);
		}
	}, 'immediate');

	apply();
}

// Reads a .sql file that sits next to the module calling it:
// read_sql(new URL("./schema.sql", import.meta.url)).
export const read_sql = (url: URL): string =>
	readFileSync(url, 'utf8');

// The bytes the database takes on disk: the file and its write-ahead log.
// Zero for an in-memory database.
export function database_bytes(db: Database): number {
	if (db.filename === ':memory:' || db.filename === '') return 0;

	return [db.filename, `${db.filename}-wal`].reduce((sum, file) => {
		try {
			return sum + statSync(file).size;
		} catch {
			return sum;
		}
	}, 0);
}

// Rewrites the file without its free pages, so deleted rows give their disk
// space back. Takes the write lock and copies the whole file: it waits up to
// the busy timeout for other svarness sessions, then throws. Returns the
// bytes on disk before and after.
export function compact_database(db: Database) {
	const before = database_bytes(db);
	db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
	db.exec('VACUUM');
	db.exec('PRAGMA wal_checkpoint(TRUNCATE)');

	return { before, after: database_bytes(db) };
}
