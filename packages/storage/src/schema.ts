import type { ChatMessage } from '@sth/core';
import type { Database } from 'bun:sqlite';
import { readFileSync } from 'node:fs';

const schema = readFileSync(
	new URL('./schema.sql', import.meta.url),
	'utf8',
);

export function starts_turn(
	role: ChatMessage['role'],
	has_turn: boolean,
) {
	return !has_turn || role === 'user';
}

function schema_version(db: Database) {
	const { user_version } = db
		.query<{ user_version: number }, []>('PRAGMA user_version')
		.get()!;
	const version = Number(user_version);
	if (version !== 0 && version !== 1) {
		throw new Error(
			`Unsupported storage schema version ${version} (supported: 1)`,
		);
	}
	return version;
}

// Version 0 is a new, empty database. Later versions add an upgrade step here.
export function apply_schema(db: Database): void {
	const version = schema_version(db);
	db.run('PRAGMA foreign_keys = ON');
	if (version === 1) return;
	db.transaction(() => {
		// Another opener may have created the schema before we got the write lock.
		if (schema_version(db) === 1) return;
		db.run(schema);
		db.run('PRAGMA user_version = 1');
	}).immediate();
}
