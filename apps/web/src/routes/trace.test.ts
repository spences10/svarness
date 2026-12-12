import {
	Conversation,
	type ChatModel,
	type SessionTrace,
	type TraceSpanDetail,
} from '@svarness/core';
import { afterEach, expect, test } from 'vite-plus/test';
import { start_web } from '../server.svelte.ts';
import { TestSettings } from '../test-settings.svelte.ts';
import type { WebServices } from './index.ts';

const quiet: ChatModel = { async reply() {} };
const running: { stop(): void }[] = [];

afterEach(() => {
	for (const r of running.splice(0)) r.stop();
});

const span = {
	id: 7,
	kind: 'tool',
	name: 'run_command',
	started_at: 100,
	ended_at: 250,
	duration_ms: 150,
	failed: true,
	error_text: 'Exit code 2.',
	exit_code: 2,
	provider: null,
	model: null,
	input_tokens: null,
	output_tokens: null,
	cache_read_tokens: null,
	cache_write_tokens: null,
	cost_usd: null,
	child_sessions: [],
} as const;

const trace = (session_id: string): SessionTrace => ({
	session_id,
	workspace: '/w',
	started_at: 100,
	ended_at: 250,
	failures: 1,
	last_event: 8,
	capped: false,
	prompts: [
		{
			ordinal: 0,
			runs: [
				{
					turn_id: 't1',
					started_at: 100,
					ended_at: 250,
					spans: [span],
					requests: 0,
					tools: 1,
					failures: 1,
					reverted: null,
					input_tokens: 0,
					output_tokens: 0,
					cost_usd: 0,
				},
			],
		},
	],
});

const detail: TraceSpanDetail = {
	...span,
	turn_id: 't1',
	turn_ordinal: 0,
	call_id: 'c1',
	arguments: '{"command":"false"}',
	output: 'Exit code 2.',
	stop_reason: null,
	truncated: false,
};

const asked: (string | undefined)[] = [];

async function open(extra: Partial<WebServices> = {}) {
	const conversation = new Conversation({ model: quiet });

	const web = await start_web({
		conversation,
		services: {
			usage: () => {
				throw new Error('none');
			},
			read_file: async () => '',
			trace: (session) => {
				asked.push(session);

				return trace(session ?? 'current');
			},
			trace_span: (session, id) => (id === 7 ? detail : undefined),
			...extra,
		},
		settings: new TestSettings(),
	});

	running.push(web, { stop: () => conversation.dispose() });
	const base = new URL(web.url);
	const cookie = `svarness_web=${base.searchParams.get('token')}`;

	return {
		origin: base.origin,
		get: (path: string) =>
			fetch(base.origin + path, { headers: { cookie } }),
	};
}

test('the trace routes need the token and a loopback Host', async () => {
	const s = await open();

	for (const path of ['/api/trace', '/api/trace/span?id=7'])
		expect((await fetch(s.origin + path)).status).toBe(401);

	expect(
		(
			await fetch(s.origin + '/api/trace', {
				headers: { cookie: 'svarness_web=wrong' },
			})
		).status,
	).toBe(401);

	expect(
		(
			await fetch(s.origin + '/api/trace', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: '{}',
			})
		).status,
	).toBe(401);
});

test('/api/trace returns the current session, or the one asked for', async () => {
	const s = await open();
	const current = await s.get('/api/trace');

	expect(current.status).toBe(200);
	expect(current.headers.get('content-type')).toContain('json');
	expect(await current.json()).toEqual(trace('current'));

	const other = await s.get('/api/trace?session=abc%20d');

	expect((await other.json()).session_id).toBe('abc d');
	expect(asked.slice(-2)).toEqual([undefined, 'abc d']);

	expect(
		(await s.get('/api/trace?session=' + 'x'.repeat(201))).status,
	).toBe(400);
});

test('/api/trace/span returns one span with its record, and rejects bad ids', async () => {
	const s = await open();
	const found = await s.get('/api/trace/span?id=7');

	expect(found.status).toBe(200);
	expect(await found.json()).toEqual(detail);
	const missing = await s.get('/api/trace/span?id=8');
	expect(missing.status).toBe(404);
	expect(missing.headers.get('content-type')).toBe(
		'text/plain; charset=utf-8',
	);
	expect(await missing.text()).toBe(
		'No such span in this session.\n',
	);
	expect((await s.get('/api/trace/span')).status).toBe(400);
	expect((await s.get('/api/trace/span?id=-1')).status).toBe(400);
	expect((await s.get('/api/trace/span?id=7;drop')).status).toBe(400);
});

test('without a log the trace routes answer 503, and a failing log does too', async () => {
	const none = await open({
		trace: undefined,
		trace_span: undefined,
	});

	expect((await none.get('/api/trace')).status).toBe(503);
	expect((await none.get('/api/trace/span?id=7')).status).toBe(503);

	const broken = await open({
		trace: () => {
			throw new Error('database is locked');
		},
	});

	const failed = await broken.get('/api/trace');

	expect(failed.status).toBe(503);
	expect(await failed.text()).not.toContain('locked');
});

test('other /api paths are not found', async () => {
	const s = await open();

	expect((await s.get('/api/nothing')).status).toBe(404);
});
