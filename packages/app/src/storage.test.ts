import type { ChatMessage, Telemetry } from '@svarness/domain';
import { request_record } from '@svarness/domain/testing';
import { open_database, type Database } from '@svarness/sqlite';
import { temp_folder } from '@svarness/test-support';
import { statSync } from 'node:fs';
import { join } from 'node:path';
import { expect, onTestFinished, test } from 'vite-plus/test';
import { open_session_stores } from './open-stores.ts';
import {
	prune_old_sessions,
	prune_sessions,
	storage_services,
	type SessionRetention,
} from './storage.ts';

const day = 24 * 60 * 60 * 1000;
const w = 'work';
const month = { session_days: 30, undo_days: 30 };

const telemetry: Telemetry = {
	requests: [
		request_record({
			provider: 'p',
			model: 'm',
			started_at: 1,
			ended_at: 2,
			input_tokens: 1,
			output_tokens: 1,
			cost_usd: 0.1,
		}),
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

const stores_for = (db: Database) =>
	open_session_stores(
		db,
		() => false,
		(t) => t,
	);

function setup(ages: Record<string, number>) {
	const db = open_database(':memory:');
	onTestFinished(() => db.close());
	const stores = stores_for(db);
	const { history } = stores;
	const now = Date.now();

	const updated = db.prepare(
		'UPDATE sessions SET updated = ? WHERE workspace = ? AND id = ?',
	);

	for (const [id, age] of Object.entries(ages)) {
		history.save(w, id, [
			{ role: 'user', text: `question ${id}` },
			diff,
		]);
		stores.telemetry.record(w, id, 0, telemetry);
		stores.telemetry.record_side(w, id, {
			...telemetry.requests[0],
			kind: 'naming',
			cost_usd: 0.01,
		});
		updated.run(now - age * day, w, id);
	}

	function agent(parent: string, id: string, age: number) {
		history.save_agent(w, parent, id, id, [
			{ role: 'user', text: 'task' },
		]);
		updated.run(now - age * day, w, id);
	}

	function prune(retention: SessionRetention, ...open: string[]) {
		const keep = open.map((id) => ({ workspace: w, id }));

		return prune_sessions(db, stores, retention, keep, now);
	}

	return { db, stores, history, agent, prune };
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

test.each([0, -1, Number.NaN])(
	'a retention of %s days keeps sessions and their undo data',
	(days) => {
		const { db, history, prune } = setup({
			ancient: 5000,
			recent: 0,
		});

		const before = history.load(w, 'ancient');
		expect(prune({ session_days: days, undo_days: days })).toEqual({
			sessions: 0,
			undo: 0,
		});
		expect(ids(db)).toEqual(['ancient', 'recent']);
		expect(history.load(w, 'ancient')).toEqual(before);
		expect(rows(db, 'turns')).toBe(2);
		expect(rows(db, 'messages')).toBe(4);
		expect(rows(db, 'model_requests')).toBe(2);
	},
);

test('only sessions past the limit go with their turns, messages and telemetry', () => {
	const { db, stores, prune } = setup({ old: 91, fresh: 90 });
	const old = stores.context.store(w, 'old');
	const fresh = stores.context.store(w, 'fresh');

	for (const store of [old, fresh])
		store.capture({
			tool: 'read',
			summary: 'notes',
			text: 'example',
		});

	const indexed = db.prepare<{ n: number }, [string]>(
		'SELECT count(*) AS n FROM message_fts WHERE message_fts MATCH ?',
	);

	expect(indexed.get('old')!.n).toBe(1);
	expect(prune({ session_days: 90, undo_days: 0 })).toEqual({
		sessions: 1,
		undo: 0,
	});
	expect(ids(db)).toEqual(['fresh']);
	expect(old.search('example')).toHaveLength(0);
	expect(fresh.search('example')).toHaveLength(1);
	expect(rows(db, 'turns')).toBe(1);
	expect(rows(db, 'messages')).toBe(2);
	expect(rows(db, 'model_requests')).toBe(1);
	expect(rows(db, 'tool_calls')).toBe(1);
	expect(rows(db, 'side_requests')).toBe(1);
	expect(indexed.get('old')!.n).toBe(0);
	expect(indexed.get('fresh')!.n).toBe(1);
});

test('an open session keeps its telemetry and undo data however old it is', () => {
	const { db, history, prune } = setup({ open: 400, old: 400 });
	prune(month, 'open');
	expect(ids(db)).toEqual(['open']);
	expect(rows(db, 'model_requests')).toBe(1);
	expect(history.load(w, 'open')?.[1]).toMatchObject(diff);
});

test('a pinned widget protects its session and undo data', () => {
	const { db, history, prune } = setup({ pinned: 400, plain: 400 });
	history.save_pins(w, 'pinned', [
		{ source: 'git_status', args: {} },
	]);
	prune(month);
	expect(ids(db)).toEqual(['pinned']);
	expect(history.load(w, 'pinned')?.[1]).toMatchObject(diff);
});

test('a recent agent keeps its coordinator, and expired agents go with theirs', () => {
	const { db, stores, agent, prune } = setup({
		running: 400,
		gone: 400,
	});

	agent('running', 'agent-a', 30);
	agent('gone', 'agent-b', 31);
	stores.telemetry.record(w, 'agent-b', 0, telemetry);
	prune({ session_days: 30, undo_days: 0 });
	expect(ids(db)).toEqual(['agent-a', 'running']);
	expect(rows(db, 'model_requests')).toBe(1);
});

test('an open agent protects its coordinator and undo data', () => {
	const { db, history, agent, prune } = setup({ boss: 400 });
	agent('boss', 'agent-a', 400);
	prune(month, 'agent-a');
	expect(ids(db)).toEqual(['agent-a', 'boss']);
	expect(history.load(w, 'boss')?.[1]).toMatchObject(diff);
});

test('undo data goes before the session, which stays and still reads', () => {
	const { db, history, prune } = setup({ middle: 31, fresh: 30 });
	expect(prune({ session_days: 0, undo_days: 30 })).toEqual({
		sessions: 0,
		undo: 1,
	});
	expect(ids(db)).toEqual(['fresh', 'middle']);
	expect(history.load(w, 'middle')?.[1]).toMatchObject({
		text: 'done',
		changes: [{ path: 'a.ts', status: 'applied', omitted: true }],
	});
	expect(history.load(w, 'fresh')?.[1]).toMatchObject(diff);
});

test('failed deletion rolls back telemetry too, and only startup swallows the error', () => {
	const { db, stores, prune } = setup({ old: 100 });
	db.exec(`CREATE TEMP TRIGGER fail_delete BEFORE DELETE ON sessions
		BEGIN SELECT RAISE(ABORT, 'delete failed'); END`);
	expect(() => prune(month)).toThrow('delete failed');
	expect(ids(db)).toEqual(['old']);
	expect(rows(db, 'model_requests')).toBe(1);

	const startup = () => prune_old_sessions(db, stores, month, []);
	expect(startup).not.toThrow();
	expect(ids(db)).toEqual(['old']);
	expect(rows(db, 'model_requests')).toBe(1);
	db.exec('DROP TRIGGER fail_delete');
	startup();
	expect(ids(db)).toEqual([]);
});

test('the report counts each kind and compacting makes the file smaller', () => {
	const dir = temp_folder('svarness-storage-');
	const file = join(dir, 'state.db');
	using db = open_database(file);
	const stores = stores_for(db);

	for (let i = 0; i < 40; i++) {
		stores.history.save(w, `s${i}`, [
			{ role: 'user', text: 'x'.repeat(20_000) },
			{ role: 'assistant', text: 'y'.repeat(20_000) },
		]);
		stores.telemetry.record(w, `s${i}`, 0, telemetry);
	}

	const location = { path: file, source: 'default' } as const;
	const storage = storage_services(db, location, stores);
	const report = storage.report();
	expect(report.location).toEqual(location);
	expect(report.history).toContainEqual({
		label: 'Sessions',
		value: 40,
	});
	expect(report.history).toContainEqual({
		label: 'Messages',
		value: 80,
	});
	expect(report.activity).toContainEqual({
		label: 'Model requests',
		value: 40,
	});
	expect(report.bytes).toBeGreaterThan(1_000_000);

	db.exec('DELETE FROM sessions');
	const { before, after } = storage.compact();
	expect(after).toBeLessThan(before / 10);
	expect(statSync(file).size).toBe(after);
});
