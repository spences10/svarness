import type { Telemetry } from '@svarness/core';
import { Database } from 'bun:sqlite';
import { expect, test } from 'bun:test';
import { open_telemetry } from './index';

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
		.query<{ n: number }, []>(`SELECT count(*) AS n FROM ${table}`)
		.get()!.n;

test('record stores rows once per turn and usage() sums them', () => {
	using db = new Database(':memory:');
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

test('forget drops the telemetry of the given turn and later ones only', () => {
	using db = new Database(':memory:');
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
	using db = new Database(':memory:');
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
		db.query('SELECT error FROM model_requests').values(),
	).toEqual([['Request failed.']]);
});

test('the schema has no foreign keys and keys rows by turn ordinal', () => {
	using db = new Database(':memory:');
	open_telemetry(db);
	expect(
		db
			.query(
				"SELECT 1 FROM sqlite_schema WHERE sql LIKE '%REFERENCES%'",
			)
			.all(),
	).toEqual([]);
	expect(
		db
			.query(
				"SELECT name FROM sqlite_schema WHERE name = 'turn_usage'",
			)
			.all(),
	).toHaveLength(1);
});
