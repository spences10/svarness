import type { ChatMessage } from '@sth/core';
import { apply_schema } from '@sth/sqlite';
import type { Database } from 'bun:sqlite';
import { readFileSync } from 'node:fs';

const schema = readFileSync(
	new URL('./schema.sql', import.meta.url),
	'utf8',
);

type SessionSummary = { id: string; title: string; updated: number };
type StoredMessage = ChatMessage & {
	turn_id: number;
	turn_ordinal: number;
	ordinal: number;
};
export type History = ReturnType<typeof open_history>;

function starts_turn(role: ChatMessage['role'], has_turn: boolean) {
	return !has_turn || role === 'user';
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

export function open_history(db: Database) {
	apply_schema(db, 'history', 1, schema);
	// Preserve save order when timestamps tie, without REPLACE cascading to turns.
	const upsert =
		db.prepare(`INSERT INTO sessions (workspace, id, title, updated)
		VALUES (?, ?, ?, ?) ON CONFLICT(workspace, id) DO UPDATE SET
		rowid = excluded.rowid, title = excluded.title, updated = excluded.updated`);
	const recent = db.prepare<
		SessionSummary,
		[string]
	>(`SELECT id, title, updated
		FROM sessions WHERE workspace = ? ORDER BY updated DESC, rowid DESC LIMIT 100`);
	const search = db.prepare<
		SessionSummary,
		[string, string, string, string]
	>(`
		SELECT id, title, updated FROM sessions WHERE workspace = ? AND (
			instr(lower(title), lower(?)) > 0 OR id IN (
				SELECT t.session_id FROM message_fts
				JOIN messages m ON m.id = message_fts.rowid
				JOIN turns t ON t.id = m.turn_id
				WHERE t.workspace = ? AND message_fts MATCH ?
			)
		) ORDER BY updated DESC, rowid DESC LIMIT 100`);
	const exists = db.prepare(
		'SELECT 1 FROM sessions WHERE workspace = ? AND id = ?',
	);
	const rows = db.prepare<StoredMessage, [string, string]>(`
		SELECT t.id AS turn_id, t.ordinal AS turn_ordinal, m.ordinal, m.role, m.text
		FROM turns t JOIN messages m ON m.turn_id = t.id
		WHERE t.workspace = ? AND t.session_id = ? ORDER BY t.ordinal, m.ordinal`);
	const trim_turns = db.prepare(
		'DELETE FROM turns WHERE workspace = ? AND session_id = ? AND ordinal > ?',
	);
	const trim_messages = db.prepare(
		'DELETE FROM messages WHERE turn_id = ? AND ordinal > ?',
	);
	const new_turn = db.prepare(
		'INSERT INTO turns (workspace, session_id, ordinal) VALUES (?, ?, ?)',
	);
	const new_message = db.prepare(
		'INSERT INTO messages (turn_id, ordinal, role, text) VALUES (?, ?, ?, ?)',
	);
	const persist = db.transaction(
		(
			workspace: string,
			id: string,
			title: string,
			transcript: ChatMessage[],
		) => {
			upsert.run(workspace, id, title, Date.now());
			const previous = rows.all(workspace, id);
			let i = 0;
			while (
				i < previous.length &&
				i < transcript.length &&
				previous[i].role === transcript[i].role &&
				previous[i].text === transcript[i].text
			)
				i++;
			// A replacement snapshot discards only the diverging suffix. An append
			// does not write any existing turn, message, or FTS entry.
			const last = previous[i - 1];
			let turn = last?.turn_id;
			let turn_ordinal = last?.turn_ordinal ?? -1;
			let ordinal = last?.ordinal ?? -1;
			if (i < previous.length) {
				trim_turns.run(workspace, id, turn_ordinal);
				if (last) trim_messages.run(last.turn_id, ordinal);
			}
			for (; i < transcript.length; i++) {
				const { role, text } = transcript[i];
				if (starts_turn(role, turn !== undefined)) {
					turn = Number(
						new_turn.run(workspace, id, ++turn_ordinal)
							.lastInsertRowid,
					);
					ordinal = -1;
				}
				new_message.run(turn, ++ordinal, role, text);
			}
		},
	);
	return {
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
			persist(workspace, id, title, transcript);
		},
		list(workspace: string, query = ''): SessionSummary[] {
			const needle = query.trim();
			if (!needle) return recent.all(workspace);
			const words = needle.match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
			const expression =
				words.map((w) => `"${w}"*`).join(' AND ') || '""';
			return search.all(workspace, needle, workspace, expression);
		},
		load(workspace: string, id: string): ChatMessage[] | undefined {
			const found = rows.all(workspace, id);
			if (found.length || exists.get(workspace, id))
				return found.map(displayed_message);
			return undefined;
		},
	};
}
