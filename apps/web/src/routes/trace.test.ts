import type { SessionTrace, TraceSpanDetail } from '@svarness/domain';
import { expect, test } from 'vite-plus/test';
import { open_dashboard } from '../dashboard/test.ts';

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
	events: [],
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

test('/api/trace returns the current session, or the one asked for', async () => {
	const asked: (string | undefined)[] = [];

	const s = await open_dashboard({
		trace: (session) => {
			asked.push(session);

			return trace(session ?? 'current');
		},
	});

	const current = await s.get('/api/trace');

	expect(current.status).toBe(200);
	expect(current.headers.get('content-type')).toContain('json');
	expect(await current.json()).toEqual(trace('current'));

	const other = await s.get('/api/trace?session=abc%20d');

	expect((await other.json()).session_id).toBe('abc d');
	expect(asked).toEqual([undefined, 'abc d']);

	expect(
		(await s.get('/api/trace?session=' + 'x'.repeat(201))).status,
	).toBe(400);
});

test('/api/trace/span returns one span with its record, and rejects bad ids', async () => {
	const s = await open_dashboard({
		trace_span: (_session, id) => (id === 7 ? detail : undefined),
	});

	const found = await s.get('/api/trace/span?id=7');

	expect(found.status).toBe(200);
	expect(await found.json()).toEqual(detail);
	expect((await s.get('/api/trace/span?id=8')).status).toBe(404);
	expect((await s.get('/api/trace/span')).status).toBe(400);
	expect((await s.get('/api/trace/span?id=-1')).status).toBe(400);
	expect((await s.get('/api/trace/span?id=7;drop')).status).toBe(400);
});

test('a failing log returns 503 without database details', async () => {
	const broken = await open_dashboard();
	expect((await broken.get('/api/trace/span?id=7')).status).toBe(503);
	const failed = await broken.get('/api/trace');

	expect(failed.status).toBe(503);
	expect(await failed.text()).not.toContain('locked');
});

test('other /api paths are not found', async () => {
	const s = await open_dashboard();

	expect((await s.get('/api/nothing')).status).toBe(404);
	expect((await s.get('/api/trace/other')).status).toBe(404);
});
