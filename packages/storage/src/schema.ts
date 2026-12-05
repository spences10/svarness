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

const upgrade_to_2 = readFileSync(
	new URL(
		'./upgrades/002-telemetry-and-context.sql',
		import.meta.url,
	),
	'utf8',
);
const current = 2;

function schema_version(db: Database) {
	const { user_version } = db
		.query<{ user_version: number }, []>('PRAGMA user_version')
		.get()!;
	const version = Number(user_version);
	if (
		version < 0 ||
		version > current ||
		!Number.isInteger(version)
	) {
		throw new Error(
			`Unsupported storage schema version ${version} (supported: 0-${current})`,
		);
	}
	return version;
}

// Version 0 is a new, empty database and gets the full schema. Each older
// version runs its upgrade file.
export function apply_schema(db: Database): void {
	const first = schema_version(db);
	db.run('PRAGMA foreign_keys = ON');
	if (first === current) return;
	db.transaction(() => {
		// Another opener may have changed the schema before we got the write lock.
		const version = schema_version(db);
		if (version === current) return;
		db.run(version === 0 ? schema : upgrade_to_2);
		db.run(`PRAGMA user_version = ${current}`);
	}).immediate();
}
