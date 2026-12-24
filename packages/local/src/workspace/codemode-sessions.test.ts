import { rejects } from 'node:assert/strict';
import { expect, test } from 'vite-plus/test';
import { run_codemode } from '../codemode.ts';
import { codemode_sessions } from '../index.ts';

const files = { read: async () => 'text', list: async () => 'a' };
const signal = new AbortController().signal;

const count = `store('count', (load('count') ?? 0) + 1);
	return load('count');`;

const metrics = (
	overrides: Record<string, number | boolean> = {},
) => ({
	queueMs: 1,
	startupMs: 2,
	elapsedMs: 10,
	toolMs: 3,
	calls: 2,
	failures: 0,
	inputBytes: 100,
	outputBytes: 200,
	reused: false,
	...overrides,
});

test('a session reads back what its script wrote', () => {
	const sessions = codemode_sessions();
	const first = sessions.environment('one');

	first.commit?.({ set: { count: 1, note: 'hi' }, delete: [] });

	expect(sessions.environment('one')).toBe(first);
	expect(sessions.environment('one').store).toEqual({
		count: 1,
		note: 'hi',
	});
});

test('one session never reads or writes another session store', () => {
	const sessions = codemode_sessions();

	sessions
		.environment('one')
		.commit?.({ set: { count: 1 }, delete: [] });

	expect(sessions.environment('two').store).toEqual({});
	expect(sessions.environment('one').store).toEqual({ count: 1 });
	expect(sessions.sessions()).toEqual(['one', 'two']);

	sessions.forget('one');
	expect(sessions.measures('one')).toBeUndefined();
	expect(sessions.environment('one').store).toEqual({});
});

test('a write names any key without reaching object prototypes', () => {
	const sessions = codemode_sessions();
	const store = sessions.environment('one').store!;

	sessions.environment('one').commit?.({
		set: JSON.parse('{"__proto__":{"polluted":1}}'),
		delete: [],
	});

	expect(Object.getPrototypeOf(store)).toBe(null);
	expect(Object.keys(store)).toEqual(['__proto__']);
	expect('polluted' in {}).toBe(false);

	sessions
		.environment('one')
		.commit?.({ set: {}, delete: ['__proto__'] });
	expect(Object.keys(store)).toEqual([]);
});

test('a real script keeps its store across runs and leaves other sessions alone', async () => {
	const sessions = codemode_sessions();

	expect(
		await run_codemode(
			files,
			count,
			signal,
			[],
			undefined,
			sessions.environment('one'),
		),
	).toBe('1');
	expect(
		await run_codemode(
			files,
			count,
			signal,
			[],
			undefined,
			sessions.environment('one'),
		),
	).toBe('2');
	expect(
		await run_codemode(
			files,
			"return load('count');",
			signal,
			[],
			undefined,
			sessions.environment('two'),
		),
	).toBe('(no output)');

	expect(sessions.environment('one').store).toEqual({ count: 2 });
	expect(sessions.measures('one')?.runs).toBe(2);
});

test('an aborted script reports its metrics and commits nothing', async () => {
	const sessions = codemode_sessions();
	const environment = sessions.environment('one');

	environment.commit?.({ set: { count: 1 }, delete: [] });

	const stopping = new AbortController();

	const busy = `store('count', 2);
		const end = Date.now() + 5000;
		while (Date.now() < end) {}`;

	setTimeout(() => stopping.abort(new Error('stop')), 50);

	await rejects(
		run_codemode(
			files,
			busy,
			stopping.signal,
			[],
			undefined,
			environment,
		),
		{ message: 'stop' },
	);

	expect(sessions.measures('one')?.runs).toBe(1);
	expect(environment.store).toEqual({ count: 1 });
});

test('metrics add up per session and reach the listener', () => {
	const seen: [string, number][] = [];

	const sessions = codemode_sessions((session, run) =>
		seen.push([session, run.calls]),
	);

	expect(sessions.measures('one')).toBeUndefined();

	sessions.environment('one').metrics?.(metrics());
	sessions
		.environment('one')
		.metrics?.(metrics({ calls: 1, failures: 1, reused: true }));
	sessions.environment('two').metrics?.(metrics({ elapsedMs: 5 }));

	expect(sessions.measures('one')).toEqual({
		runs: 2,
		calls: 3,
		failures: 1,
		reused: 1,
		queueMs: 2,
		startupMs: 4,
		elapsedMs: 20,
		toolMs: 6,
		inputBytes: 200,
		outputBytes: 400,
	});
	expect(sessions.measures('two')?.runs).toBe(1);
	expect(seen).toEqual([
		['one', 2],
		['one', 1],
		['two', 2],
	]);
});
