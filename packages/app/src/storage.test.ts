import type { ChatMessage, Telemetry } from '@svarness/core';
import { expired_sessions } from '@svarness/history';
import { open_database, type Database } from '@svarness/sqlite';
import { mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vite-plus/test';
import { open_session_stores } from './open-stores.ts';
import {
	prune_old_sessions,
	prune_sessions,
	storage_services,
} from './storage.ts';

const day = 24 * 60 * 60 * 1000;
const now = Date.UTC(2026, 5, 1);
const w = 'work';

const telemetry: Telemetry = {
	requests: [
		{
			provider: 'p',
			model: 'm',
			started_at: 1,
			ended_at: 2,
			input_tokens: 1,
			output_tokens: 1,
			cache_read_tokens: 0,
			cache_write_tokens: 0,
			cost_usd: 0.1,
		},
	],
	tools: [
		{
			call_id: 'c',
			name: 'read',
			started_at: 1,
			ended_at: 2,
			is_error: false,
			result_bytes: 3,
		},
	],
	commands: [],
};

const diff: ChatMessage = {
	role: 'assistant',
	text: 'done',
	changes: [
		{
			path: 'a.ts',
			status: 'applied',
			before: 'old',
			after: 'new',
		},
	],
};

// A session saved `age` days before `now`, with a turn, a reply that
// changed a file, and telemetry.
function save(
	db: Database,
	stores: ReturnType<typeof open_session_stores>,
	id: string,
	age: number,
) {
	stores.history.save(w, id, [
		{ role: 'user', text: `question ${id}` },
		diff,
	]);
	stores.telemetry.record(w, id, 0, telemetry);
	stores.telemetry.record_side(w, id, {
		kind: 'naming',
		started_at: 1,
		ended_at: 2,
		input_tokens: 1,
		output_tokens: 1,
		cache_read_tokens: 0,
		cache_write_tokens: 0,
		cost_usd: 0.01,
	});
	db.prepare(
		'UPDATE sessions SET updated = ? WHERE workspace = ? AND id = ?',
	).run(now - age * day, w, id);
}

function setup() {
	const db = open_database(':memory:');

	const stores = open_session_stores(
		db,
		() => false,
		(t) => t,
	);

	return { db, stores };
}

const ids = (db: Database) =>
	db
		.prepare<{ id: string }, []>(
			'SELECT id FROM sessions ORDER BY id',
		)
		.all()
		.map((r) => r.id);

const rows = (db: Database, table: string) =>
	db
		.prepare<{ n: number }, []>(`SELECT count(*) AS n FROM ${table}`)
		.get()!.n;

test('the defaults delete no session and no undo data, however old', () => {
	const { db, stores } = setup();
	save(db, stores, 'ancient', 5000);
	save(db, stores, 'recent', 0);
	const before = stores.history.load(w, 'ancient');

	expect(
		prune_sessions(
			db,
			stores,
			{ session_days: 0, undo_days: 0 },
			[],
			now,
		),
	).toEqual({ sessions: 0, undo: 0 });
	expect(ids(db)).toEqual(['ancient', 'recent']);
	expect(stores.history.load(w, 'ancient')).toEqual(before);
	expect(rows(db, 'turns')).toBe(2);
	expect(rows(db, 'messages')).toBe(4);
	expect(rows(db, 'model_requests')).toBe(2);
});

test('settings values that are not a positive number delete nothing', () => {
	const { db, stores } = setup();
	save(db, stores, 'ancient', 5000);

	for (const days of [Number.NaN, -1, 0])
		prune_sessions(
			db,
			stores,
			{ session_days: days, undo_days: days },
			[],
			now,
		);

	expect(ids(db)).toEqual(['ancient']);
});

test('a session past the limit goes with its turns, messages and telemetry', () => {
	const { db, stores } = setup();
	save(db, stores, 'old', 100);
	save(db, stores, 'fresh', 10);

	expect(
		prune_sessions(
			db,
			stores,
			{ session_days: 90, undo_days: 0 },
			[],
			now,
		),
	).toEqual({ sessions: 1, undo: 0 });
	expect(ids(db)).toEqual(['fresh']);
	expect(rows(db, 'turns')).toBe(1);
	expect(rows(db, 'messages')).toBe(2);
	expect(rows(db, 'model_requests')).toBe(1);
	expect(rows(db, 'tool_calls')).toBe(1);
	expect(rows(db, 'side_requests')).toBe(1);
	expect(
		db
			.prepare<{ n: number }, []>(
				"SELECT count(*) AS n FROM message_fts WHERE message_fts MATCH 'old'",
			)
			.get()!.n,
	).toBe(0);
});

test('an open session is kept however old it is', () => {
	const { db, stores } = setup();
	save(db, stores, 'open', 400);
	save(db, stores, 'old', 400);

	prune_sessions(
		db,
		stores,
		{ session_days: 30, undo_days: 30 },
		[{ workspace: w, id: 'open' }],
		now,
	);

	expect(ids(db)).toEqual(['open']);
	expect(rows(db, 'model_requests')).toBe(1);
	// Its undo data stays too.
	expect(
		stores.history.load(w, 'open')?.[1].changes?.[0],
	).toMatchObject({
		before: 'old',
		after: 'new',
	});
});

test('a session with a pinned widget is kept', () => {
	const { db, stores } = setup();
	save(db, stores, 'pinned', 400);
	save(db, stores, 'plain', 400);
	stores.history.save_pins(w, 'pinned', [
		{ source: 'git_status', args: {} },
	]);
	db.prepare('UPDATE sessions SET updated = ? WHERE id = ?').run(
		now - 400 * day,
		'pinned',
	);

	prune_sessions(
		db,
		stores,
		{ session_days: 30, undo_days: 0 },
		[],
		now,
	);

	expect(ids(db)).toEqual(['pinned']);
});

test('a session is kept while one of its agents was used inside the limit, and agents go with their session', () => {
	const { db, stores } = setup();
	save(db, stores, 'running', 400);
	save(db, stores, 'gone', 400);
	stores.history.save_agent(w, 'running', 'agent-a', 'a', [
		{ role: 'user', text: 'task' },
	]);
	stores.history.save_agent(w, 'gone', 'agent-b', 'b', [
		{ role: 'user', text: 'task' },
	]);
	stores.telemetry.record(w, 'agent-b', 0, telemetry);
	// agent-a was saved just now; agent-b long ago.
	db.prepare('UPDATE sessions SET updated = ? WHERE id = ?').run(
		now - 400 * day,
		'agent-b',
	);
	db.prepare('UPDATE sessions SET updated = ? WHERE id = ?').run(
		now,
		'agent-a',
	);

	prune_sessions(
		db,
		stores,
		{ session_days: 30, undo_days: 0 },
		[],
		now,
	);

	expect(ids(db)).toEqual(['agent-a', 'running']);
	expect(rows(db, 'model_requests')).toBe(1);
});

test('a pinned agent keeps its coordinator and siblings only in its workspace', () => {
	const { db, stores } = setup();
	const { history } = stores;
	const task: ChatMessage[] = [{ role: 'user', text: 'task' }];
	const pins = [{ source: 'git_status', args: {} }];

	for (const workspace of [w, 'other']) {
		history.save(workspace, 'boss', task);
		history.save_agent(workspace, 'boss', 'agent', 'a', task);
	}

	history.save_agent(w, 'boss', 'sibling', 'b', task);
	history.save_pins(w, 'agent', pins);
	db.prepare('UPDATE sessions SET updated = ?').run(now - 400 * day);

	expect(expired_sessions(db, 30, now)).toEqual([
		{ workspace: 'other', id: 'boss' },
		{ workspace: 'other', id: 'agent' },
	]);
	expect(
		prune_sessions(
			db,
			stores,
			{ session_days: 30, undo_days: 0 },
			[],
			now,
		),
	).toEqual({ sessions: 2, undo: 0 });
	expect(ids(db)).toEqual(['agent', 'boss', 'sibling']);
	expect(history.load_pins(w, 'agent')).toEqual(pins);
});

test('an open agent keeps its coordinator', () => {
	const { db, stores } = setup();
	save(db, stores, 'boss', 400);
	stores.history.save_agent(w, 'boss', 'agent-a', 'a', [
		{ role: 'user', text: 'task' },
	]);
	db.prepare('UPDATE sessions SET updated = ?').run(now - 400 * day);

	prune_sessions(
		db,
		stores,
		{ session_days: 30, undo_days: 0 },
		[{ workspace: w, id: 'agent-a' }],
		now,
	);

	expect(ids(db)).toEqual(['agent-a', 'boss']);
});

test('undo data goes before the session, which stays and still reads', () => {
	const { db, stores } = setup();
	save(db, stores, 'middle', 50);
	save(db, stores, 'fresh', 1);

	expect(
		prune_sessions(
			db,
			stores,
			{ session_days: 0, undo_days: 30 },
			[],
			now,
		),
	).toEqual({ sessions: 0, undo: 1 });
	expect(ids(db)).toEqual(['fresh', 'middle']);
	expect(stores.history.load(w, 'middle')?.[1]).toMatchObject({
		text: 'done',
		changes: [{ path: 'a.ts', status: 'applied', omitted: true }],
	});
	expect(
		stores.history.load(w, 'fresh')?.[1].changes?.[0],
	).toMatchObject({
		before: 'old',
		after: 'new',
	});
});

test('a failing prune leaves the sessions as they were', () => {
	const { db, stores } = setup();
	save(db, stores, 'old', 100);
	const { remove } = stores.history;
	stores.history.remove = () => {
		throw new Error('boom');
	};

	expect(() =>
		prune_sessions(
			db,
			stores,
			{ session_days: 30, undo_days: 0 },
			[],
			now,
		),
	).toThrow('boom');
	expect(ids(db)).toEqual(['old']);
	expect(rows(db, 'model_requests')).toBe(1);
	stores.history.remove = remove;
	// The start-up prune swallows the same failure.
	stores.history.remove = () => {
		throw new Error('boom');
	};

	expect(() =>
		prune_old_sessions(
			db,
			stores,
			{ session_days: 30, undo_days: 0 },
			[],
		),
	).not.toThrow();
});

test('the report counts each kind and compacting makes the file smaller', () => {
	const dir = mkdtempSync(join(tmpdir(), 'svarness-storage-'));

	try {
		const file = join(dir, 'state.db');
		using db = open_database(file);

		const stores = open_session_stores(
			db,
			() => false,
			(t) => t,
		);

		for (let i = 0; i < 40; i++) {
			stores.history.save(w, `s${i}`, [
				{ role: 'user', text: 'x'.repeat(20_000) },
				{ role: 'assistant', text: 'y'.repeat(20_000) },
			]);
			stores.telemetry.record(w, `s${i}`, 0, telemetry);
		}

		const storage = storage_services(
			db,
			{ path: file, source: 'default' },
			stores,
		);

		const report = storage.report();
		expect(report.location).toEqual({
			path: file,
			source: 'default',
		});
		expect(report.rows).toContainEqual({
			label: 'Sessions',
			count: 40,
		});
		expect(report.rows).toContainEqual({
			label: 'Messages',
			count: 80,
		});
		expect(report.rows).toContainEqual({
			label: 'Model requests',
			count: 40,
		});
		expect(report.bytes).toBeGreaterThan(1_000_000);

		db.exec('DELETE FROM sessions');
		const { before, after } = storage.compact();
		expect(after).toBeLessThan(before / 10);
		expect(statSync(file).size).toBe(after);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});
