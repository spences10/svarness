import type { ReplyEvent } from '@svarness/core';
import { open_database } from '@svarness/sqlite';
import { expect, test } from 'vite-plus/test';
import { observe_model, open_observability } from './index.ts';
import { session_trace, span_detail } from './trace.ts';

const where = { workspace: '/w', session_id: 's1' };

const redact = (text: string) => text;

function open(clock = { at: 0 }) {
	const db = open_database(':memory:');

	const store = open_observability(db, {
		redact,
		now: () => clock.at,
	});

	return { db, store, clock };
}

const request = (
	started_at: number,
	ended_at: number,
	extra: Partial<Extract<ReplyEvent, { type: 'request' }>> = {},
): ReplyEvent => ({
	type: 'request',
	provider: 'openai',
	model: 'gpt',
	started_at,
	ended_at,
	stop_reason: 'toolUse',
	input_tokens: 100,
	output_tokens: 20,
	cache_read_tokens: 5,
	cache_write_tokens: 0,
	cost_usd: 0.01,
	...extra,
});

const tool = (
	call_id: string,
	name: string,
	started_at: number,
	ended_at: number,
	extra: Partial<Extract<ReplyEvent, { type: 'tool_end' }>> = {},
): ReplyEvent => ({
	type: 'tool_end',
	call_id,
	name,
	started_at,
	ended_at,
	is_error: false,
	result_bytes: 2,
	detail: { arguments: `{"call":"${call_id}"}`, output: 'ok' },
	...extra,
});

const start = (call_id: string, name: string): ReplyEvent => ({
	type: 'tool_start',
	call_id,
	name,
});

// The same tool call ID can occur in both sessions and on a retry.
function held_model(
	store: ReturnType<typeof open>['store'],
	session_id: string,
) {
	const gate = Promise.withResolvers<void>();

	const model = observe_model(
		{
			async reply({ on_event, signal }) {
				on_event(start('c1', 'read'));
				await gate.promise;
				signal.throwIfAborted();
				on_event(tool('c1', 'read', 100, 200));
			},
		},
		{ observability: store },
		{
			workspace: '/w',
			session: () => session_id,
			messages: () => [],
		},
	);

	return {
		reply: (signal = new AbortController().signal) =>
			model.reply({ messages: [], signal, on_event: () => {} }),
		finish: gate.resolve,
	};
}

test('interleaved coordinator and agent tool calls share a buffer but keep their own runs', async () => {
	const { db, store } = open();
	const coordinator = held_model(store, 'coordinator');
	const agent = held_model(store, 'agent');
	const parent = coordinator.reply();
	const child = agent.reply();
	expect(store.event_total()).toBe(0);
	coordinator.finish();
	await parent;
	// The coordinator also flushed the agent's start.
	expect(store.event_total()).toBe(3);
	agent.finish();
	await child;

	const parent_runs = store.trace('coordinator').prompts[0].runs;
	const child_runs = store.trace('agent').prompts[0].runs;
	const finished = [{ spans: [{ kind: 'tool', ended_at: 200 }] }];
	expect(parent_runs).toMatchObject(finished);
	expect(child_runs).toMatchObject(finished);
	expect(parent_runs[0].turn_id).not.toBe(child_runs[0].turn_id);

	expect(
		db.prepare('SELECT sequence FROM events ORDER BY id').all(),
	).toEqual([
		{ sequence: 0 },
		{ sequence: 0 },
		{ sequence: 1 },
		{ sequence: 1 },
	]);
});

test('an aborted agent flushes without splitting the coordinator run or reusing its own run on retry', async () => {
	const { store } = open();
	const coordinator = held_model(store, 'coordinator');
	const agent = held_model(store, 'agent');
	const parent = coordinator.reply();
	const stop = new AbortController();
	const child = agent.reply(stop.signal);
	stop.abort();
	agent.finish();
	await expect(child).rejects.toBe(stop.signal.reason);
	expect(store.event_total()).toBe(2);

	await agent.reply();
	coordinator.finish();
	await parent;
	await coordinator.reply();
	expect(store.trace('agent').prompts[0].runs).toMatchObject([
		{ spans: [{ ended_at: null }] },
		{ spans: [{ ended_at: 200 }] },
	]);
	expect(store.trace('coordinator').prompts[0].runs).toMatchObject([
		{ spans: [{ ended_at: 200 }] },
		{ spans: [{ ended_at: 200 }] },
	]);
});

// A prompt's run as the app records it: a start row, then an end row, per
// tool call, between requests.
function record_run(
	store: ReturnType<typeof open>['store'],
	clock: { at: number },
	ordinal: number,
	events: readonly [number, ReplyEvent][],
) {
	const record = store.reply_recorder(where);

	for (const [at, event] of events) {
		clock.at = at;
		record(ordinal, event);
	}

	store.flush();
}

test('reads a session as prompts with their spans in time order', () => {
	const { db, store, clock } = open();

	record_run(store, clock, 0, [
		[1000, request(1000, 1400)],
		[1450, start('c1', 'read')],
		[1700, tool('c1', 'read', 1450, 1700)],
		[2300, request(1800, 2300)],
	]);

	record_run(store, clock, 1, [[5000, request(4800, 5000)]]);

	const trace = session_trace(db, where.session_id);

	expect(trace.session_id).toBe('s1');
	expect(trace.prompts.map((p) => p.ordinal)).toEqual([0, 1]);
	const [first] = trace.prompts[0].runs;

	expect(first.spans.map((s) => [s.kind, s.name])).toEqual([
		['request', 'gpt'],
		['tool', 'read'],
		['request', 'gpt'],
	]);

	expect(first.spans.map((s) => s.duration_ms)).toEqual([
		400, 250, 500,
	]);

	expect(first.spans.map((s) => s.started_at)).toEqual([
		1000, 1450, 1800,
	]);

	expect(first.started_at).toBe(1000);
	expect(first.ended_at).toBe(2300);
	expect(first.requests).toBe(2);
	expect(first.tools).toBe(1);
	expect(first.input_tokens).toBe(200);
	expect(first.cost_usd).toBeCloseTo(0.02);
	expect(trace.started_at).toBe(1000);
	expect(trace.ended_at).toBe(5000);
	expect(trace.capped).toBe(false);
	expect(trace.last_event).toBeGreaterThan(0);
});

test('marks failed tool calls and requests, with error text and exit code', () => {
	const { db, store, clock } = open();

	record_run(store, clock, 0, [
		[100, start('c1', 'run_command')],
		[
			200,
			tool('c1', 'run_command', 100, 200, {
				is_error: true,
				detail: {
					arguments: '{"command":"false"}',
					output: 'Exit code 2.\nboom',
				},
			}),
		],
		[400, request(300, 400, { error: 'rate limited' })],
		[500, start('c2', 'read')],
		[600, tool('c2', 'read', 500, 600)],
	]);

	const trace = session_trace(db, where.session_id);
	const [shell, failed_request, ok] = trace.prompts[0].runs[0].spans;

	expect(shell.failed).toBe(true);
	expect(shell.exit_code).toBe(2);
	expect(shell.error_text).toContain('boom');
	expect(failed_request.failed).toBe(true);
	expect(failed_request.error_text).toBe('rate limited');
	expect(ok.failed).toBe(false);
	expect(trace.failures).toBe(2);
	expect(trace.prompts[0].runs[0].failures).toBe(2);
});

test('a steering message shows as two runs, the second under the next ordinal', () => {
	const { db, store, clock } = open();

	const record = store.reply_recorder(where);
	clock.at = 100;
	record(0, request(0, 100));
	clock.at = 150;
	record(0, start('c1', 'read'));
	clock.at = 250;
	record(0, tool('c1', 'read', 150, 250));
	clock.at = 400;
	record(1, request(260, 400));
	store.flush();

	const trace = session_trace(db, where.session_id);

	expect(trace.prompts.map((p) => p.ordinal)).toEqual([0, 1]);

	const runs = trace.prompts.flatMap((p) => p.runs);

	expect(runs).toHaveLength(2);
	expect(runs[0].turn_id).not.toBe(runs[1].turn_id);
	expect(runs[0].ended_at).toBeLessThanOrEqual(runs[1].started_at);
	expect(runs.map((r) => r.spans.length)).toEqual([2, 1]);
});

test('a rewound turn run again is a second run of the same prompt', () => {
	const { db, store, clock } = open();

	record_run(store, clock, 0, [[100, request(0, 100)]]);
	record_run(store, clock, 0, [[900, request(800, 900)]]);

	const trace = session_trace(db, where.session_id);

	expect(trace.prompts).toHaveLength(1);
	expect(trace.prompts[0].runs.map((r) => r.started_at)).toEqual([
		0, 800,
	]);
});

test('a tool call with no end row is an open span that keeps its id when it ends', () => {
	const { db, store, clock } = open();

	const record = store.reply_recorder(where);
	clock.at = 100;
	record(0, start('c1', 'run_command'));

	// What the page reads mid-turn.
	const running = store.trace(where.session_id).prompts[0].runs[0]
		.spans[0];

	expect(running.ended_at).toBeNull();
	expect(running.duration_ms).toBeNull();
	expect(running.failed).toBe(false);

	clock.at = 300;
	record(0, tool('c1', 'run_command', 100, 300));

	const done = session_trace(db, where.session_id).prompts[0].runs[0]
		.spans;

	expect(done).toHaveLength(1);
	expect(done[0].id).toBe(running.id);
	expect(done[0].ended_at).toBe(300);
});

test('a session opens from any workspace, and an unknown id is empty', () => {
	const { db, store, clock } = open();
	const elsewhere = { workspace: '/other', session_id: 's2' };

	const record = store.reply_recorder(elsewhere);
	clock.at = 100;
	record(0, request(0, 100));
	record(0, tool('c1', 'read', 100, 150));
	store.flush();

	const trace = store.trace('s2');

	expect(trace.workspace).toBe('/other');
	expect(trace.prompts[0].runs[0].spans.map((s) => s.kind)).toEqual([
		'request',
		'tool',
	]);

	const [first] = trace.prompts[0].runs[0].spans;

	expect(store.span('s2', first.id)?.name).toBe('gpt');
	// A span id of another session is not found through this one.
	expect(store.span('s1', first.id)).toBeUndefined();

	const none = session_trace(db, 'nope');

	expect(none.prompts).toEqual([]);
	expect(none.workspace).toBeNull();
	expect(none.started_at).toBeNull();
	expect(none.last_event).toBe(0);
});

test('keeps the newest events when the trace is capped', () => {
	const { db, store, clock } = open();

	record_run(store, clock, 0, [
		[100, request(0, 100)],
		[200, request(100, 200)],
		[300, request(200, 300)],
	]);

	const trace = session_trace(db, where.session_id, 2);

	expect(trace.capped).toBe(true);

	expect(
		trace.prompts[0].runs[0].spans.map((s) => s.started_at),
	).toEqual([100, 200]);
});

test('span_detail returns the arguments, output and record of a span', () => {
	const { db, store, clock } = open();

	record_run(store, clock, 0, [
		[100, request(0, 100, { stop_reason: 'stop' })],
		[150, start('c1', 'run_command')],
		[
			250,
			tool('c1', 'run_command', 150, 250, {
				is_error: true,
				detail: {
					arguments: '{"command":"ls"}',
					output: 'Exit code 1.\nnope',
				},
			}),
		],
	]);

	const [req, shell] = session_trace(db, where.session_id).prompts[0]
		.runs[0].spans;

	const call = span_detail(db, where.session_id, shell.id);

	expect(call?.name).toBe('run_command');
	expect(call?.failed).toBe(true);
	expect(call?.exit_code).toBe(1);
	expect(call?.output).toContain('nope');
	expect(JSON.parse(call?.arguments ?? '{}')).toEqual({
		command: 'ls',
	});
	expect(call?.turn_ordinal).toBe(0);
	expect(call?.truncated).toBe(false);

	const model = span_detail(db, where.session_id, req.id);

	expect(model?.stop_reason).toBe('stop');
	expect(model?.input_tokens).toBe(100);
	expect(model?.cost_usd).toBe(0.01);
	expect(model?.output).toBeNull();
});

test('span_detail finds nothing for another session, a missing id or a corrupt payload', () => {
	const { db, store, clock } = open();

	record_run(store, clock, 0, [[100, request(0, 100)]]);

	const [span] = session_trace(db, where.session_id).prompts[0]
		.runs[0].spans;

	expect(span_detail(db, 'other', span.id)).toBeUndefined();

	expect(span_detail(db, where.session_id, 9999)).toBeUndefined();

	db.prepare('UPDATE events SET payload_json = ? WHERE id = ?').run(
		'not json',
		span.id,
	);

	expect(
		span_detail(db, where.session_id, span.id)?.stop_reason,
	).toBeNull();
});
