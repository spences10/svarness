import type { SessionTrace, TraceSpan } from '@svarness/domain';
import {
	failure_after,
	live_trace,
	output_language,
	span_time_text,
	time_bar,
	trace_activity,
	trace_hash,
} from '@svarness/presentation';
import { expect, test } from 'vite-plus/test';
import { parse_trace_route } from './model.ts';

const span = (id: number, failed = false): TraceSpan => ({
	id,
	kind: 'tool',
	name: 'read',
	started_at: id * 10,
	ended_at: id * 10 + 5,
	duration_ms: 5,
	failed,
	error_text: null,
	exit_code: null,
	provider: null,
	model: null,
	input_tokens: null,
	output_tokens: null,
	cache_read_tokens: null,
	cache_write_tokens: null,
	cost_usd: null,
	child_sessions: [],
});

const trace = (...prompts: TraceSpan[][]): SessionTrace => ({
	session_id: 's',
	workspace: '/w',
	started_at: 0,
	ended_at: 0,
	failures: 0,
	last_event: 0,
	events: [],
	capped: false,
	prompts: prompts.map((spans, ordinal) => ({
		ordinal,
		runs: [
			{
				turn_id: `t${ordinal}`,
				started_at: 0,
				ended_at: 0,
				spans,
				requests: 0,
				tools: spans.length,
				failures: 0,
				reverted: null,
				input_tokens: 0,
				output_tokens: 0,
				cost_usd: 0,
			},
		],
	})),
});

test('only the active run advances between events without changing recorded totals', () => {
	const saved = trace([span(1)], [span(2)]);
	expect(live_trace(saved, 500)).toBe(saved);
	const live = live_trace({ ...saved, active_turn: 't1' }, 500);
	const activity = trace_activity(live);
	expect(activity.turns.map((t) => t.elapsed_ms)).toEqual([0, 500]);
	expect(activity.turns[1].tool_ms).toBe(5);
	expect(saved.prompts[1].runs[0].ended_at).toBe(0);
	expect(live.ended_at).toBe(500);
});

test('the address names a session and a span', () => {
	expect(parse_trace_route('#/session')).toEqual({
		session: undefined,
		span: undefined,
	});

	expect(parse_trace_route('#/session/abc-1?span=42')).toEqual({
		session: 'abc-1',
		span: 42,
	});

	expect(parse_trace_route('#/session?span=7')).toEqual({
		session: undefined,
		span: 7,
	});

	expect(
		parse_trace_route('#/session/abc?span=x')?.span,
	).toBeUndefined();
	expect(parse_trace_route('#/observability')).toBeUndefined();
	expect(parse_trace_route('#/sessions')).toBeUndefined();
	expect(parse_trace_route('#/session/%E0%A4%A')).toBeUndefined();
	expect(parse_trace_route('')).toBeUndefined();
});

test('trace_hash and parse_trace_route round-trip', () => {
	for (const route of [
		{ session: undefined, span: undefined },
		{ session: undefined, span: 3 },
		{ session: 'a b/c', span: undefined },
		{ session: 'abc', span: 99 },
		{ session: 'ab/c', span: 12, tab: 'events' as const },
	])
		expect(parse_trace_route(trace_hash(route))).toEqual(route);
});

test('next failure moves on in page order across prompts and wraps', () => {
	const t = trace(
		[span(1), span(2, true)],
		[span(3), span(4, true), span(5)],
	);

	expect(failure_after(t, undefined)).toBe(2);
	expect(failure_after(t, 2)).toBe(4);
	expect(failure_after(t, 4)).toBe(2);
	// From a span that is not a failure, the next failure after it.
	expect(failure_after(t, 3)).toBe(4);
	expect(failure_after(t, 5)).toBe(2);
	expect(failure_after(t, 999)).toBe(2);
	expect(failure_after(trace([span(1)]), undefined)).toBeUndefined();
});

test('bars sit on the axis, keep a visible width, and open spans run to the end', () => {
	expect(time_bar(0, 50, 0, 100)).toEqual({ left: 0, width: 50 });
	expect(time_bar(50, 50, 0, 100).width).toBeGreaterThan(0);
	expect(time_bar(50, null, 0, 100)).toEqual({ left: 50, width: 50 });
	const end = time_bar(100, 100, 0, 100);

	expect(end.left + end.width).toBeLessThanOrEqual(100);
	// An empty axis does not divide by zero.
	expect(Number.isFinite(time_bar(5, 5, 5, 5).left)).toBe(true);
});

test('durations read in ms under a second, then seconds', () => {
	expect(span_time_text(null)).toBe('running');
	expect(span_time_text(250)).toBe('250ms');
	expect(span_time_text(1500)).toBe('1.5s');
});

test('a read is highlighted by its path extension', () => {
	const read = (path: string | number) =>
		output_language('read', JSON.stringify({ path }));

	expect(read('apps/terminal/src/main.ts')).toBe('typescript');
	expect(read('a/b.SVELTE')).toBe('svelte');
	expect(read('a/b.yml')).toBe('yaml');
	expect(read('a/Makefile')).toBeUndefined();
	expect(read('a.d/.gitignore')).toBeUndefined();
	expect(read('a/b.unknown')).toBeUndefined();
	expect(read(3)).toBeUndefined();
});

test('other tools and unreadable arguments stay plain', () => {
	const args = JSON.stringify({ path: 'a.ts' });

	expect(output_language('run_command', args)).toBeUndefined();
	expect(output_language('write', args)).toBeUndefined();
	expect(output_language('read', null)).toBeUndefined();
	expect(output_language('read', 'not json')).toBeUndefined();
	expect(output_language('read', 'null')).toBeUndefined();
});
