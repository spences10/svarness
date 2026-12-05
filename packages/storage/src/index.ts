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
import { create_context } from './context';
import { apply_schema, starts_turn } from './schema';

type SessionSummary = { id: string; title: string; updated: number };
export type Usage = {
	turns: number;
	requests: number;
	tools: number;
	tool_errors: number;
	input_tokens: number;
	output_tokens: number;
	cache_read_tokens: number;
	cost_usd: number;
	duration_ms: number;
};
export type ToolUsage = {
	name: string;
	calls: number;
	errors: number;
	avg_ms: number;
};
type StoredMessage = ChatMessage & {
	turn_id: number;
	turn_ordinal: number;
	ordinal: number;
};

function database_path(path: string | undefined) {
	if (path === ':memory:') return path;
	const state =
		process.env.XDG_STATE_HOME || join(homedir(), '.local', 'state');
	const file = resolve(
		path ?? join(state, 'svelte-terminal-harness', 'history.db'),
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
		apply_schema(db);
		const get_setting = db.prepare<{ value: string }, [string]>(
			'SELECT value FROM settings WHERE key = ?',
		);
		const set_setting = db.prepare(
			'INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)',
		);
		const delete_setting = db.prepare(
			'DELETE FROM settings WHERE key = ?',
		);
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
		const history = db.prepare<StoredMessage, [string, string]>(`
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
		const add_request =
			db.prepare(`INSERT OR IGNORE INTO model_requests
			(turn_id, ordinal, provider, model, started_at, ended_at, stop_reason,
			input_tokens, output_tokens, cache_read_tokens, cache_write_tokens, cost_usd, error)
			VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
		const add_tool = db.prepare(`INSERT OR IGNORE INTO tool_calls
			(turn_id, ordinal, call_id, name, started_at, ended_at, is_error, result_bytes)
			VALUES (?, ?, ?, ?, ?, ?, ?, ?)`);
		const usage_totals = db.prepare<Usage, [string, string | null]>(`
			SELECT count(*) AS turns,
				coalesce(sum(requests), 0) AS requests,
				coalesce(sum(tools), 0) AS tools,
				coalesce(sum(tool_errors), 0) AS tool_errors,
				coalesce(sum(input_tokens), 0) AS input_tokens,
				coalesce(sum(output_tokens), 0) AS output_tokens,
				coalesce(sum(cache_read_tokens), 0) AS cache_read_tokens,
				coalesce(sum(cost_usd), 0) AS cost_usd,
				coalesce(sum(duration_ms), 0) AS duration_ms
			FROM turn_usage WHERE workspace = ?1 AND (?2 IS NULL OR session_id = ?2)`);
		const usage_tools = db.prepare<
			ToolUsage,
			[string, string | null]
		>(`
			SELECT c.name, count(*) AS calls, sum(c.is_error) AS errors,
				avg(c.ended_at - c.started_at) AS avg_ms
			FROM tool_calls c JOIN turns t ON t.id = c.turn_id
			WHERE t.workspace = ?1 AND (?2 IS NULL OR t.session_id = ?2)
			GROUP BY c.name ORDER BY calls DESC, c.name LIMIT 5`);
		const persist = db.transaction(
			(
				workspace: string,
				id: string,
				title: string,
				transcript: ChatMessage[],
				original: readonly ChatMessage[],
			) => {
				upsert.run(workspace, id, title, Date.now());
				const previous = history.all(workspace, id);
				let i = 0;
				// Turn id of each transcript message, to place its telemetry.
				const turn_ids: number[] = [];
				while (
					i < previous.length &&
					i < transcript.length &&
					previous[i].role === transcript[i].role &&
					previous[i].text === transcript[i].text
				)
					turn_ids[i] = previous[i++].turn_id;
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
					turn_ids[i] = turn!;
				}
				const counts = new Map<number, [number, number]>();
				for (let m = 0; m < original.length; m++) {
					const telemetry = original[m].telemetry;
					if (original[m].role !== 'assistant' || !telemetry)
						continue;
					const turn_id = turn_ids[m];
					const count = counts.get(turn_id) ?? [0, 0];
					counts.set(turn_id, count);
					for (const r of telemetry.requests)
						add_request.run(
							turn_id,
							count[0]++,
							r.provider ?? null,
							r.model ?? null,
							r.started_at,
							r.ended_at,
							r.stop_reason ?? null,
							r.input_tokens,
							r.output_tokens,
							r.cache_read_tokens,
							r.cache_write_tokens,
							r.cost_usd,
							r.error ?? null,
						);
					for (const c of telemetry.tools)
						add_tool.run(
							turn_id,
							count[1]++,
							c.call_id,
							c.name,
							c.started_at,
							c.ended_at,
							c.is_error ? 1 : 0,
							c.result_bytes,
						);
				}
			},
		);
		const { context, purge_context } = create_context(db);
		return {
			context,
			purge_context,
			getSetting(key: string): string | undefined {
				return get_setting.get(key)?.value;
			},
			// undefined removes the setting.
			setSetting(key: string, value: string | undefined): void {
				if (value === undefined) delete_setting.run(key);
				else set_setting.run(key, value);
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
				persist(workspace, id, title, transcript, messages);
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
				const rows = history.all(workspace, id);
				if (rows.length || exists.get(workspace, id))
					return rows.map(displayed_message);
				return undefined;
			},
			// Totals and the five most-called tools; one session or the whole workspace.
			usage(
				workspace: string,
				session_id?: string,
			): { totals: Usage; tools: ToolUsage[] } {
				const scope = session_id ?? null;
				return {
					totals: usage_totals.get(workspace, scope)!,
					tools: usage_tools
						.all(workspace, scope)
						.map((t) => ({ ...t, avg_ms: Math.round(t.avg_ms) })),
				};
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
