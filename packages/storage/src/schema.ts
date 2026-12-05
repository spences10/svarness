import type { ChatMessage } from '@sth/core';
import type { Database } from 'bun:sqlite';

export function starts_turn(
	role: ChatMessage['role'],
	has_turn: boolean,
) {
	return !has_turn || role === 'user';
}

function migrate_transcripts(db: Database) {
	const sessions = db.query<
		{ workspace: string; id: string; transcript: string },
		[]
	>('SELECT workspace, id, transcript FROM sessions');
	const insert_turn = db.prepare(
		'INSERT INTO turns (workspace, session_id, ordinal) VALUES (?, ?, ?)',
	);
	const insert_message = db.prepare(
		'INSERT INTO messages (turn_id, ordinal, role, text) VALUES (?, ?, ?, ?)',
	);
	for (const { workspace, id, transcript } of sessions.iterate()) {
		let messages: unknown;
		try {
			messages = JSON.parse(transcript);
		} catch {
			throw new Error('Invalid legacy transcript JSON');
		}
		if (!Array.isArray(messages))
			throw new Error('Invalid legacy transcript');
		let turn: number | bigint | null = null;
		let turn_ordinal = 0,
			message_ordinal = 0;
		for (const message of messages) {
			if (
				!message ||
				(message.role !== 'user' && message.role !== 'assistant') ||
				typeof message.text !== 'string'
			)
				throw new Error('Invalid legacy transcript message');
			if (starts_turn(message.role, turn !== null)) {
				turn = insert_turn.run(
					workspace,
					id,
					turn_ordinal++,
				).lastInsertRowid;
				message_ordinal = 0;
			}
			insert_message.run(
				turn,
				message_ordinal++,
				message.role,
				message.text,
			);
		}
	}
	db.run('ALTER TABLE sessions DROP COLUMN transcript');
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

export function migrate_schema(db: Database): void {
	const version = schema_version(db);
	db.run('PRAGMA foreign_keys = ON');
	if (version === 1) return;
	db.transaction(() => {
		// Another opener may have migrated the database before we got the write lock.
		if (schema_version(db) === 1) return;
		const legacy = db
			.query(
				"SELECT 1 FROM sqlite_schema WHERE type = 'table' AND name = 'sessions'",
			)
			.get();
		db.run(`
			CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
			CREATE TABLE IF NOT EXISTS sessions (
				workspace TEXT NOT NULL, id TEXT NOT NULL, title TEXT NOT NULL,
				updated INTEGER NOT NULL, PRIMARY KEY (workspace, id)
			);
			CREATE INDEX IF NOT EXISTS sessions_recent ON sessions(workspace, updated DESC);
			CREATE TABLE turns (
				id INTEGER PRIMARY KEY, workspace TEXT NOT NULL, session_id TEXT NOT NULL,
				ordinal INTEGER NOT NULL CHECK (ordinal >= 0), UNIQUE (workspace, session_id, ordinal),
				FOREIGN KEY (workspace, session_id) REFERENCES sessions(workspace, id) ON DELETE CASCADE
			);
			CREATE TABLE messages (
				id INTEGER PRIMARY KEY, turn_id INTEGER NOT NULL REFERENCES turns(id) ON DELETE CASCADE,
				ordinal INTEGER NOT NULL CHECK (ordinal >= 0), role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
				text TEXT NOT NULL, UNIQUE (turn_id, ordinal)
			);
			CREATE VIRTUAL TABLE message_fts USING fts5(text, content='messages', content_rowid='id');
			CREATE TRIGGER message_fts_insert AFTER INSERT ON messages BEGIN
				INSERT INTO message_fts(rowid, text) VALUES (new.id, new.text);
			END;
			CREATE TRIGGER message_fts_delete AFTER DELETE ON messages BEGIN
				INSERT INTO message_fts(message_fts, rowid, text) VALUES ('delete', old.id, old.text);
			END;
			CREATE TRIGGER message_fts_update AFTER UPDATE ON messages BEGIN
				INSERT INTO message_fts(message_fts, rowid, text) VALUES ('delete', old.id, old.text);
				INSERT INTO message_fts(rowid, text) VALUES (new.id, new.text);
			END;
		`);
		if (legacy) migrate_transcripts(db);
		db.run('PRAGMA user_version = 1');
	}).immediate();
}
