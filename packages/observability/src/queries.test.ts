import type { ReplyEvent } from '@svarness/domain';
import { open_database } from '@svarness/sqlite';
import { expect, test } from 'vite-plus/test';
import {
	model_history_text,
	open_observability,
	percentile,
	type ModelHistory,
} from './index.ts';

const hour = 3_600_000;
const day = 24 * hour;
const base = Date.UTC(2026, 0, 10, 12);
const everything = { from: 0, to: base + 10 * day };

const open = () =>
	open_observability(open_database(':memory:'), {
		redact: (text) => text,
	});

const tool = (
	name: string,
	ended_at: number,
	duration: number,
	error?: string,
): ReplyEvent => ({
	type: 'tool_end',
	call_id: `${name}-${ended_at}`,
	name,
	started_at: ended_at - duration,
	ended_at,
	is_error: !!error,
	result_bytes: 1,
	detail: { arguments: '{}', output: error ?? 'ok' },
});

const request = (
	ended_at: number,
	duration: number,
	cost: number,
): Extract<ReplyEvent, { type: 'request' }> => ({
	type: 'request',
	provider: 'p',
	model: 'm',
	started_at: ended_at - duration,
	ended_at,
	stop_reason: 'stop',
	input_tokens: 100,
	output_tokens: 10,
	cache_read_tokens: 5,
	cache_write_tokens: 0,
	cost_usd: cost,
});

// Session aaa in /w1: two turns, two days. Session bbb in /w2: one turn.
function seeded() {
	const store = open();
	const a = { workspace: '/w1', session_id: 'aaa' };
	const b = { workspace: '/w2', session_id: 'bbb' };

	store.record(a, 0, request(base, 1000, 0.5));
	store.record(a, 0, tool('read', base + 10, 100));
	store.record(a, 0, tool('read', base + 20, 300));
	store.record(
		a,
		0,
		tool('run_command', base + 30, 5000, 'Exit code 1.\nboom'),
	);
	store.end_turn();
	store.record(a, 1, request(base + day, 3000, 0.25));
	store.record(a, 1, tool('read', base + day + 10, 900));
	store.end_turn();
	store.record(b, 0, request(base + 2 * day, 2000, 1));
	store.record(b, 0, tool('grep', base + 2 * day + 10, 50));
	store.end_turn();

	return store;
}

test('percentile uses the nearest rank and is 0 for none', () => {
	expect(percentile([], 0.5)).toBe(0);
	expect(percentile([5], 0.95)).toBe(5);
	expect(percentile([1, 2, 3, 4], 0.5)).toBe(2);
	expect(percentile([1, 2, 3, 4], 0.95)).toBe(4);
	expect(
		percentile(
			Array.from({ length: 100 }, (_, i) => i + 1),
			0.95,
		),
	).toBe(95);
});

test('overview totals, error rate and latency percentiles', () => {
	const { totals, latency } = seeded().overview(everything);

	expect(totals).toMatchObject({
		sessions: 2,
		turns: 3,
		requests: 3,
		tool_calls: 5,
		tool_errors: 1,
		error_rate: 0.2,
		input_tokens: 300,
		output_tokens: 30,
		cache_read_tokens: 15,
	});
	expect(totals.cost_usd).toBeCloseTo(1.75);
	expect(latency).toEqual({ p50_ms: 2000, p95_ms: 3000 });
});

test('overview buckets cost and turns per day, in the range offset', () => {
	const store = seeded();

	expect(store.overview(everything).days).toEqual([
		{ day: '2026-01-10', cost_usd: 0.5, turns: 1 },
		{ day: '2026-01-11', cost_usd: 0.25, turns: 1 },
		{ day: '2026-01-12', cost_usd: 1, turns: 1 },
	]);

	// 12:00 UTC is 01:00 the next day at +13h.
	const shifted = store.overview({
		...everything,
		offset_ms: 13 * hour,
	});

	expect(shifted.days.map((d) => d.day)).toEqual([
		'2026-01-11',
		'2026-01-12',
		'2026-01-13',
	]);
});

test('overview lists the tools that took longest in total and recent sessions first', () => {
	const { slowest_tools, recent_sessions } =
		seeded().overview(everything);

	expect(slowest_tools.map((t) => t.name)).toEqual([
		'run_command',
		'read',
		'grep',
	]);
	expect(recent_sessions.map((s) => s.session_id)).toEqual([
		'bbb',
		'aaa',
	]);
});

test('the range limits every view', () => {
	const store = seeded();
	const second_day = { from: base + day, to: base + 2 * day };

	expect(store.overview(second_day).totals).toMatchObject({
		turns: 1,
		tool_calls: 1,
		sessions: 1,
	});
	expect(
		store.sessions(second_day).sessions.map((s) => s.session_id),
	).toEqual(['aaa']);
	expect(store.tools(second_day).tools.map((t) => t.name)).toEqual([
		'read',
	]);
	expect(store.tools(second_day).failures).toEqual([]);
	// `to` is not included.
	expect(
		store.overview({ from: base, to: base }).totals.requests,
	).toBe(0);
});

test('tools: calls, errors, percentiles, max and total time', () => {
	const { tools } = seeded().tools(everything);

	expect(tools[0]).toEqual({
		name: 'run_command',
		calls: 1,
		errors: 1,
		p50_ms: 5000,
		p95_ms: 5000,
		max_ms: 5000,
		total_ms: 5000,
	});

	expect(tools.find((t) => t.name === 'read')).toEqual({
		name: 'read',
		calls: 3,
		errors: 0,
		p50_ms: 300,
		p95_ms: 900,
		max_ms: 900,
		total_ms: 1300,
	});
});

test('failures carry the error text and what links to the span', () => {
	const { failures } = seeded().tools(everything);

	expect(failures).toHaveLength(1);
	expect(failures[0]).toMatchObject({
		tool_name: 'run_command',
		error_text: 'Exit code 1.\nboom',
		exit_code: 1,
		workspace: '/w1',
		session_id: 'aaa',
		call_id: `run_command-${base + 30}`,
		ts: base + 30,
	});
	expect(failures[0].turn_id).toMatch(/^[0-9a-f-]{36}$/);
});

test('a failure names the span it has in the session trace', () => {
	const store = seeded();
	const [failure] = store.tools(everything).failures;

	const span = store
		.trace(failure.session_id)
		.prompts.flatMap((p) => p.runs.flatMap((r) => r.spans))
		.find((s) => s.id === failure.span_id);

	expect(span?.failed).toBe(true);
	expect(span?.name).toBe('run_command');
});

test('sessions: counts per session, workspace filter and limit', () => {
	const store = seeded();
	const { sessions, workspaces } = store.sessions(everything);
	const a = sessions.find((s) => s.session_id === 'aaa')!;

	expect(a).toMatchObject({
		workspace: '/w1',
		turns: 2,
		tool_calls: 4,
		tool_errors: 1,
		input_tokens: 200,
		output_tokens: 20,
	});
	expect(a.cost_usd).toBeCloseTo(0.75);
	expect(workspaces).toEqual(['/w1', '/w2']);

	const only = (filter: Parameters<typeof store.sessions>[1]) =>
		store
			.sessions(everything, filter)
			.sessions.map((s) => s.session_id);

	expect(only({ workspace: '/w1' })).toEqual(['aaa']);
	expect(only({ limit: 1 })).toEqual(['bbb']);
});

test('workspace history counts checked and reverted runs, not requests or successful tools', () => {
	const store = open();
	const where = { workspace: '/w', session_id: 's' };
	const ask = request(base, 100, 0.25);
	store.record(where, 0, ask);
	store.record(where, 0, {
		...ask,
		response_model: 'snapshot',
		ended_at: base + 50,
	});
	store.end_turn();

	const check = {
		type: 'check',
		command: 'private command',
		output: 'private output',
		started_at: base + day,
		ended_at: base + day + 50,
	} as const;

	store.record_outcome(where, 0, {
		...check,
		status: 'passed',
		exit_code: 0,
	});
	store.record_outcome(where, 0, {
		type: 'revert',
		kind: 'rewind',
		files: false,
		reverted: 0,
		stale: 0,
		failed: 0,
	});
	store.record(where, 0, ask);
	store.record_outcome(where, 0, {
		...check,
		status: 'failed',
		exit_code: 1,
	});
	store.record(where, 1, ask);
	store.record_outcome(where, 1, {
		...check,
		status: 'aborted',
		exit_code: null,
	});
	store.record(where, 2, ask);
	store.record(where, 2, tool('run_command', base + 50, 40));
	store.end_turn();

	expect(store.model_history('/w')).toEqual([
		{
			provider: 'p',
			model: 'm',
			turns: 4,
			passed: 1,
			failed: 1,
			reverted: 1,
			cost_usd: 1.25,
			duration_ms: 500,
		},
	]);
});

test('history excludes evals, other workspaces, mixed or unidentified requests and pruned runs', () => {
	const db = open_database(':memory:');
	let now = base - 1;

	const store = open_observability(db, {
		redact: (text) =>
			now >= base ? text.replace('secret', '[masked]') : text,
		now: () => now,
		days: 1,
	});

	const where = { workspace: '/w', session_id: 's' };
	const ask = request(base, 10, 1);
	store.record({ ...where, workspace: '/other' }, 0, ask);
	store.record({ ...where, session_id: 'eval' }, 0, ask);
	store.label_eval_run({
		session_id: 'eval',
		eval_run_id: 'e',
		suite: 'suite',
		case_name: 'case',
		attempt: 1,
		model: 'p/m',
	});
	const { provider: _, ...unnamed } = ask;

	for (const [i, other] of [
		{ ...ask, provider: 'other' },
		{ ...ask, model: 'other' },
		unnamed,
	].entries()) {
		store.record(where, i, other);
		store.record(where, i, ask);
	}

	store.record(where, 3, { ...ask, model: 'secret' });
	store.end_turn();
	// The eval started before the cutoff but its request is still here.
	now = base + day;
	store.prune();
	expect(store.model_history('/other')).toMatchObject([{ turns: 1 }]);
	expect(store.model_history('/w')).toEqual([]);
	db.exec(
		'DELETE FROM events WHERE turn_ordinal = 1 AND sequence = 0',
	);
	expect(store.model_history('/w')).toEqual([]);
});

const history: ModelHistory = {
	provider: 'p',
	model: 'a',
	turns: 10,
	passed: 4,
	failed: 1,
	reverted: 0,
	cost_usd: 0.5,
	duration_ms: 1500,
};

test('model advice compares finished checks, with counts and totals for context', () => {
	const advice = model_history_text([
		{ ...history, model: 'b', passed: 6, failed: 4, reverted: 1 },
		history,
	]);

	expect(advice).toContain('p/a had the highest check pass rate');
	expect(advice).toContain(
		'p/a: 10 turns; checks: 4 passed, 1 failed; 0 reverted; $0.50, 1.5s total',
	);
	expect(advice).toContain(
		'p/b: 10 turns; checks: 6 passed, 4 failed; 1 reverted',
	);
});

test('no leader from unchecked turns, one model or a tie', () => {
	const other = { ...history, model: 'b' };

	for (const rows of [
		[],
		[history],
		[history, other],
		[history, { ...other, passed: 0, failed: 0, turns: 500 }],
	])
		expect(model_history_text(rows)).toContain('No clear leader');
});

test('an empty database gives zeros and empty lists', () => {
	const store = open();

	expect(store.overview(everything)).toEqual({
		totals: {
			cost_usd: 0,
			sessions: 0,
			turns: 0,
			requests: 0,
			tool_calls: 0,
			tool_errors: 0,
			error_rate: 0,
			input_tokens: 0,
			output_tokens: 0,
			cache_read_tokens: 0,
		},
		latency: undefined,
		days: [],
		slowest_tools: [],
		recent_sessions: [],
	});
	expect(store.sessions(everything)).toEqual({
		sessions: [],
		workspaces: [],
	});
	expect(store.tools(everything)).toEqual({
		tools: [],
		failures: [],
	});
});

test('several events on one day make one bucket', () => {
	const store = open();
	const w = { workspace: '/w', session_id: 's' };

	store.record(w, 0, request(base, 10, 1));
	store.record(w, 0, request(base + 5 * hour, 10, 2));
	store.end_turn();

	expect(store.overview(everything).days).toEqual([
		{ day: '2026-01-10', cost_usd: 3, turns: 1 },
	]);
});
