import type { Telemetry } from '@svarness/core';
import { open_database, type Database } from '@svarness/sqlite';
import { expect, test } from 'vite-plus/test';
import { open_telemetry } from './index.ts';

const request = (n: number, extra = {}) => ({
	provider: 'openai',
	model: 'm',
	started_at: 1000 * n,
	ended_at: 1000 * n + 500,
	stop_reason: 'stop',
	input_tokens: 100,
	output_tokens: 10,
	cache_read_tokens: 5,
	cache_write_tokens: 0,
	cost_usd: 0.25,
	...extra,
});

const tool = (n: number, name: string, is_error = false) => ({
	call_id: `c${n}`,
	name,
	started_at: 1000 * n,
	ended_at: 1000 * n + 100,
	is_error,
	result_bytes: 42,
});

const first_turn = (): Telemetry => ({
	requests: [request(1), request(2)],
	tools: [tool(1, 'read'), tool(2, 'read', true), tool(3, 'list')],
});

const count = (db: Database, table: string) =>
	db
		.prepare<{ n: number }, []>(`SELECT count(*) AS n FROM ${table}`)
		.get()!.n;

test('record stores rows once per turn and usage() sums them', () => {
	using db = open_database(':memory:');
	const store = open_telemetry(db);
	store.record('w', 's', 0, first_turn());
	store.record('w', 's', 0, first_turn());
	store.record('w', 's', 1, { requests: [request(9)], tools: [] });
	store.record('w', 'other', 0, {
		requests: [],
		tools: [tool(1, 'x')],
	});
	expect(store.usage('w', 's')).toEqual({
		totals: {
			turns: 2,
			requests: 3,
			tools: 3,
			tool_errors: 1,
			input_tokens: 300,
			output_tokens: 30,
			cache_read_tokens: 15,
			cost_usd: 0.75,
			duration_ms: 2100 + 500,
		},
		tools: [
			{ name: 'read', calls: 2, errors: 1, avg_ms: 100 },
			{ name: 'list', calls: 1, errors: 0, avg_ms: 100 },
		],
	});
	expect(store.usage('w').totals.turns).toBe(3);
	expect(store.usage('w', 'other').totals.requests).toBe(0);
	expect(store.usage('elsewhere').totals.turns).toBe(0);
});

test('the five most-called tools are ranked across the selected sessions', () => {
	using db = open_database(':memory:');
	const store = open_telemetry(db);

	// Shared is sixth in both sessions, but first across them.
	for (const id of ['a', 'b']) {
		const tools = Array.from({ length: 15 }, (_, i) =>
			tool(i, `${id}${Math.floor(i / 3)}`),
		);

		tools.push(tool(15, 'shared'), tool(16, 'shared'));
		store.record('w', id, 0, { requests: [], tools });
	}

	const excluded = { requests: [], tools: [tool(1, 'shared', true)] };
	store.record('w', 'other', 0, excluded);
	store.record('other', 'a', 0, excluded);

	expect(store.top_tools('w', ['a', 'b'])).toEqual([
		{ name: 'shared', calls: 4, errors: 0, avg_ms: 100 },
		...['a0', 'a1', 'a2', 'a3'].map((name) => ({
			name,
			calls: 3,
			errors: 0,
			avg_ms: 100,
		})),
	]);
});

test('forget drops the telemetry of the given turn and later ones only', () => {
	using db = open_database(':memory:');
	const store = open_telemetry(db);
	store.record('w', 's', 0, first_turn());
	store.record('w', 's', 1, { requests: [request(9)], tools: [] });
	store.record('w', 'other', 1, {
		requests: [request(9)],
		tools: [],
	});
	store.forget('w', 's', 1);
	expect(store.usage('w', 's').totals).toMatchObject({
		turns: 1,
		requests: 2,
		tools: 3,
	});
	expect(store.usage('w', 'other').totals.requests).toBe(1);
	store.forget('w', 's', 0);
	expect(store.usage('w', 's').totals.turns).toBe(0);
	expect(count(db, 'tool_calls')).toBe(0);
});

test('a failed request is stored with its generic error', () => {
	using db = open_database(':memory:');
	const store = open_telemetry(db);
	store.record('w', 's', 0, {
		requests: [
			{
				started_at: 1,
				ended_at: 2,
				input_tokens: 0,
				output_tokens: 0,
				cache_read_tokens: 0,
				cache_write_tokens: 0,
				cost_usd: 0,
				error: 'Request failed.',
			},
		],
		tools: [],
	});
	expect(store.usage('w').totals.requests).toBe(1);
	expect(
		db.prepare('SELECT error FROM model_requests').values(),
	).toEqual([['Request failed.']]);
});

test('the schema has no foreign keys and keys rows by turn ordinal', () => {
	using db = open_database(':memory:');
	open_telemetry(db);
	expect(
		db
			.prepare(
				"SELECT 1 FROM sqlite_schema WHERE sql LIKE '%REFERENCES%'",
			)
			.all(),
	).toEqual([]);
	expect(
		db
			.prepare(
				"SELECT name FROM sqlite_schema WHERE name = 'turn_usage'",
			)
			.all(),
	).toHaveLength(1);
});

const run = (command: string, exit_code: number | null) => ({
	command,
	status: 'done' as const,
	exit_code,
	started_at: 10,
	ended_at: 20,
});

test('commands are stored with status, exit code and timing, and forgotten with their turn', () => {
	using db = open_database(':memory:');
	const store = open_telemetry(db);

	store.record('w', 's', 0, {
		requests: [],
		tools: [],
		commands: [run('ls', 0), run('false', 1)],
	});
	store.record('w', 's', 1, {
		requests: [],
		tools: [],
		commands: [run('make', null)],
	});
	expect(
		db
			.prepare(
				'SELECT turn_ordinal, ordinal, command, status, exit_code, started_at, ended_at FROM command_runs ORDER BY id',
			)
			.values(),
	).toEqual([
		[0, 0, 'ls', 'done', 0, 10, 20],
		[0, 1, 'false', 'done', 1, 10, 20],
		[1, 0, 'make', 'done', null, 10, 20],
	]);
	store.forget('w', 's', 1);
	expect(count(db, 'command_runs')).toBe(2);
});

test('a version 1 database upgrades to keep commands and matches a fresh one', () => {
	using old = open_database(':memory:');
	using fresh = open_database(':memory:');
	open_telemetry(fresh);

	// Version 1: the current schema without the command table.
	open_telemetry(old);
	old.exec('DROP TABLE command_runs');
	old.exec('DROP TABLE side_requests');
	old.exec(
		"UPDATE schema_versions SET version = 1 WHERE module = 'telemetry'",
	);
	open_telemetry(old).record('w', 's', 0, {
		requests: [],
		tools: [],
		commands: [run('ls', 0)],
	});
	expect(count(old, 'command_runs')).toBe(1);

	const tables = (db: Database) =>
		db
			.prepare(
				"SELECT name, sql FROM sqlite_schema WHERE type = 'table' ORDER BY name",
			)
			.values();

	expect(tables(old)).toEqual(tables(fresh));
});
