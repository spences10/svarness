import type { ChatMessage } from '@sth/core';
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

type SessionSummary = { id: string; title: string; updated: number };

function database_path(path: string | undefined) {
	if (path === ':memory:') return path;
	const state =
		process.env.XDG_STATE_HOME || join(homedir(), '.local', 'state');
	const file = resolve(
		path ?? join(state, 'svelte-terminal-harness', 'history.sqlite3'),
	);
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
			throw new Error('Session database must be a regular file');
		fchmodSync(fd, 0o600);
	} finally {
		closeSync(fd);
	}
	return file;
}

function displayed_message({ role, text }: ChatMessage): ChatMessage {
	if (
		(role !== 'assistant' && role !== 'user') ||
		typeof text !== 'string'
	) {
		throw new Error('Invalid transcript message');
	}
	return { role, text };
}

export function open_store(
	path = process.env.STH_DB_PATH || undefined,
) {
	const db = new Database(database_path(path));
	try {
		db.run(`
			CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
			CREATE TABLE IF NOT EXISTS sessions (
				workspace TEXT NOT NULL, id TEXT NOT NULL, title TEXT NOT NULL,
				updated INTEGER NOT NULL, transcript TEXT NOT NULL,
				PRIMARY KEY (workspace, id)
			);
			CREATE INDEX IF NOT EXISTS sessions_recent ON sessions(workspace, updated DESC);
		`);
		const theme = db.prepare<{ value: string }, []>(
			"SELECT value FROM settings WHERE key = 'theme'",
		);
		const set_theme = db.prepare(
			"INSERT OR REPLACE INTO settings (key, value) VALUES ('theme', ?)",
		);
		const save =
			db.prepare(`INSERT OR REPLACE INTO sessions (workspace, id, title, updated, transcript)
			VALUES (?, ?, ?, ?, ?)`);
		const list = db.prepare<
			SessionSummary,
			[string]
		>(`SELECT id, title, updated FROM sessions WHERE workspace = ?
			ORDER BY updated DESC, rowid DESC LIMIT 100`);
		const load = db.prepare<{ transcript: string }, [string, string]>(
			'SELECT transcript FROM sessions WHERE workspace = ? AND id = ?',
		);
		return {
			getTheme(): string | undefined {
				return theme.get()?.value;
			},
			setTheme(name: string): void {
				set_theme.run(name);
			},
			save(
				workspace: string,
				id: string,
				messages: readonly ChatMessage[],
			): void {
				if (!messages.length) return;
				const transcript = messages.map(displayed_message);
				const first =
					transcript.find(({ role }) => role === 'user') ??
					transcript[0];
				const title =
					first.text
						.trim()
						.replace(/\s+/gu, ' ')
						.match(/^.{0,80}/u)![0] || 'Untitled';
				// One statement replaces the entire snapshot, so readers never see partial turns.
				save.run(
					workspace,
					id,
					title,
					Date.now(),
					JSON.stringify(transcript),
				);
			},
			list(workspace: string): SessionSummary[] {
				return list.all(workspace);
			},
			load(workspace: string, id: string): ChatMessage[] | undefined {
				const row = load.get(workspace, id);
				if (!row) return undefined;
				return (JSON.parse(row.transcript) as ChatMessage[]).map(
					displayed_message,
				);
			},
			close(): void {
				db.close();
			},
		};
	} catch (error) {
		db.close();
		throw error;
	}
}
