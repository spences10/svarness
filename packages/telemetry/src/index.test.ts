import type { Telemetry } from '@svarness/domain';
import { request_record } from '@svarness/domain/testing';
import {
	count_rows,
	open_database,
	type Database,
} from '@svarness/sqlite';
import { expect, test } from 'vite-plus/test';
import { open_telemetry } from './index.ts';
import { request } from './test/request.ts';

const tool = (
	n: number,
	name: string,
	is_error = false,
	duration = 100,
) => ({
	call_id: `c${n}`,
	name,
	started_at: 1000 * n,
	ended_at: 1000 * n + duration,
	is_error,
	result_bytes: 42,
});

const first_turn = (): Telemetry => ({
	requests: [request(1), request(2)],
	tools: [tool(1, 'read'), tool(2, 'read', true), tool(3, 'list')],
});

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

test('ranks all selected calls before the cutoff and averages by call', () => {
	using db = open_database(':memory:');
	const store = open_telemetry(db);

	for (const session of ['parent', 'agent']) {
		const names = ['a', 'b', 'c', 'd', 'e'];

		const calls = names.flatMap((name) =>
			[1, 2, 3, 4].map((n) => tool(n, session + name)),
		);

		const shared =
			session === 'parent'
				? [tool(1, 'read'), tool(2, 'read', true)]
				: [1, 2, 3].map((n) => tool(n, 'read', false, 201));

		store.record('w', session, 0, {
			requests: [],
			tools: [...calls, ...shared],
		});
	}

	store.record('w', 'other', 0, first_turn());
	store.record('elsewhere', 'agent', 0, first_turn());

	const { tools, totals, agents } = store.usage('w', 'parent', [
		{ id: 'empty', name: 'idle' },
		{ id: 'agent', name: 'worker' },
	]);

	expect(agents).toMatchObject([
		{ name: 'idle', turns: 0, tools: 0 },
		{ name: 'worker', turns: 1, tools: 23 },
	]);
	expect(tools).toHaveLength(5);
	expect(tools[0]).toEqual({
		name: 'read',
		calls: 5,
		errors: 1,
		avg_ms: 161,
	});
	expect(totals).toMatchObject({
		turns: 2,
		tools: 45,
		tool_errors: 1,
	});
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
	expect(count_rows(db, 'tool_calls')).toBe(0);
});

test('a failed request is stored with its generic error', () => {
	using db = open_database(':memory:');
	const store = open_telemetry(db);
	store.record('w', 's', 0, {
		requests: [request_record({ error: 'Request failed.' })],
		tools: [],
	});
	expect(store.usage('w').totals.requests).toBe(1);
	expect(
		db.prepare('SELECT * FROM model_requests').get(),
	).toMatchObject({
		provider: null,
		model: null,
		stop_reason: null,
		cost_usd: 0,
		error: 'Request failed.',
	});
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
	expect(count_rows(db, 'command_runs')).toBe(2);
});

test('a version 1 database upgrades to keep commands and matches a fresh one', () => {
	using old = open_database(':memory:');
	using fresh = open_database(':memory:');
	open_telemetry(fresh);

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
	expect(count_rows(old, 'command_runs')).toBe(1);

	const tables = (db: Database) =>
		db
			.prepare(
				"SELECT name, sql FROM sqlite_schema WHERE type = 'table' ORDER BY name",
			)
			.values();

	expect(tables(old)).toEqual(tables(fresh));
});
