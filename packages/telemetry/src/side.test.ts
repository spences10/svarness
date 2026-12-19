import { open_database } from '@svarness/sqlite';
import { expect, test } from 'vite-plus/test';
import { open_telemetry } from './index.ts';
import { request } from './test/request.ts';

const side = (kind: 'suggestion' | 'naming') => ({
	...request(5, { cost_usd: 0.01 }),
	kind,
});

test('turn and side requests store each field in its own column', () => {
	using db = open_database(':memory:');
	const store = open_telemetry(db);
	const turn = request(1, { cache_write_tokens: 7 });

	const naming = {
		...side('naming'),
		provider: 'other',
		model: 'small',
		stop_reason: 'error',
		input_tokens: 41,
		output_tokens: 13,
		cache_read_tokens: 3,
		error: 'Request failed.',
	};

	store.record('w', 's', 4, { requests: [turn], tools: [] });
	store.record_side('w', 's', naming);

	expect(
		db.prepare('SELECT * FROM model_requests').get(),
	).toMatchObject({
		...turn,
		turn_ordinal: 4,
		ordinal: 0,
		error: null,
	});
	expect(
		db.prepare('SELECT * FROM side_requests').get(),
	).toMatchObject(naming);
});

test('side requests add to token and cost totals, are listed by kind and survive a rewind', () => {
	using db = open_database(':memory:');
	const store = open_telemetry(db);
	store.record('w', 's', 0, {
		requests: [request(1), request(2)],
		tools: [],
	});
	store.record_side('w', 's', side('suggestion'));
	store.record_side('w', 's', side('suggestion'));
	store.record_side('w', 's', side('naming'));
	store.record_side('w', 'other', side('naming'));

	const usage = store.usage('w', 's');
	expect(usage.totals.input_tokens).toBe(500);
	expect(usage.totals.output_tokens).toBe(50);
	expect(usage.totals.cache_read_tokens).toBe(25);
	expect(usage.totals.cost_usd).toBeCloseTo(0.53);
	expect(usage.totals.requests).toBe(2);
	expect(usage.totals.turns).toBe(1);
	expect(usage.side?.map((s) => [s.kind, s.requests])).toEqual([
		['naming', 1],
		['suggestion', 2],
	]);
	expect(usage.side?.[1].cost_usd).toBeCloseTo(0.02);
	expect(store.usage('w').side?.[0].requests).toBe(2);

	store.forget('w', 's', 0);
	expect(store.usage('w', 's').side).toHaveLength(2);
	expect(store.usage('w', 's').totals.requests).toBe(0);
	expect(store.usage('w', 's').totals.cost_usd).toBeCloseTo(0.03);
	expect(store.usage('w', 'none').side).toBeUndefined();
});

test('model costs and cache writes group main and side requests only in the selected sessions', () => {
	using db = open_database(':memory:');
	const store = open_telemetry(db);
	store.record('w', 's', 0, {
		requests: [
			request(1, { cache_write_tokens: 7 }),
			request(2, { provider: 'other' }),
		],
		tools: [],
	});
	store.record_side('w', 'agent', {
		...side('naming'),
		cache_write_tokens: 5,
	});
	store.record_side('w', 'unrelated', side('suggestion'));
	store.record_side('elsewhere', 's', side('naming'));
	const agents = [{ id: 'agent', name: 'worker' }];
	const report = store.usage('w', 's', agents, 'by_model');
	expect(report.agents).toMatchObject([
		{ name: 'worker', turns: 0, cost_usd: 0.01 },
	]);
	expect(report.models).toEqual([
		{
			provider: 'openai',
			model: 'm',
			cost_usd: 0.26,
			cache_write_tokens: 12,
		},
		{
			provider: 'other',
			model: 'm',
			cost_usd: 0.25,
			cache_write_tokens: 0,
		},
	]);
});

test('a version 2 database upgrades to keep its rows and gains side requests', () => {
	using db = open_database(':memory:');
	open_telemetry(db).record('w', 's', 0, {
		requests: [request(1)],
		tools: [],
	});
	db.exec('DROP TABLE side_requests');
	db.exec(
		"UPDATE schema_versions SET version = 2 WHERE module = 'telemetry'",
	);

	const store = open_telemetry(db);
	store.record_side('w', 's', side('naming'));
	expect(store.usage('w').totals.requests).toBe(1);
	expect(store.usage('w').totals.cost_usd).toBeCloseTo(0.26);
});
