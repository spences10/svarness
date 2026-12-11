import type { TraceSpan, TraceSpanDetail } from '@svarness/core';
import { expect, test } from 'vite-plus/test';
import type { Component } from 'svelte';
import { render } from 'svelte/server';
import TraceDetail from './detail.svelte';
import TraceTimeline from './timeline.svelte';

const html = <Props extends object>(
	component: Component<Props>,
	props: Props,
) =>
	render(component, { props })
		.body.replace(/<!--[\s\S]*?-->/g, '')
		.replace(/\s+/g, ' ');

const span = (
	id: number,
	extra: Partial<TraceSpan> = {},
): TraceSpan => ({
	id,
	kind: 'tool',
	name: `tool${id}`,
	started_at: 1000 + id * 100,
	ended_at: 1000 + id * 100 + 50,
	duration_ms: 50,
	failed: false,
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
	...extra,
});

const run = (
	turn_id: string,
	spans: TraceSpan[],
	reverted: 'undo' | 'rewind' | null = null,
) => ({
	turn_id,
	started_at: spans[0].started_at,
	ended_at: spans.at(-1)!.ended_at ?? 0,
	spans,
	requests: 0,
	tools: spans.length,
	failures: spans.filter((s) => s.failed).length,
	reverted,
	input_tokens: 0,
	output_tokens: 0,
	cost_usd: 0,
});

const prompt = {
	ordinal: 0,
	runs: [run('t1', [span(1), span(2, { failed: true })])],
};

test('a failed span is marked and every span links to itself in the address', () => {
	const out = html(TraceTimeline, {
		prompt,
		session: 'abc',
		selected: 2,
		failures_only: false,
	});

	expect(out).toContain('href="#/session/abc?span=1"');
	expect(out).toContain('href="#/session/abc?span=2"');
	expect(out).toMatch(/class="trace-span tool failed selected"/);
	expect(out).toContain('✗ tool2');
	expect(out).not.toContain('✗ tool1');
});

test('failures only hides spans that did not fail', () => {
	const out = html(TraceTimeline, {
		prompt,
		session: undefined,
		selected: undefined,
		failures_only: true,
	});

	expect(out).toContain('tool2');
	expect(out).not.toContain('tool1<');
	expect(out).toContain('href="#/session?span=2"');
});

test('a prompt run again after a rewind says so', () => {
	const out = html(TraceTimeline, {
		prompt: {
			ordinal: 3,
			runs: [run('a', [span(1)]), run('b', [span(5)])],
		},
		session: undefined,
		selected: undefined,
		failures_only: false,
	});

	expect(out).toContain('Prompt 4');
	expect(out).toContain('Run again after a rewind');
});

test('a check span is drawn like a tool, red when it failed, and a reverted run says how', () => {
	const out = html(TraceTimeline, {
		prompt: {
			ordinal: 0,
			runs: [
				run(
					'a',
					[
						span(1),
						span(2, { kind: 'check', name: 'check', failed: true }),
					],
					'undo',
				),
				run('b', [span(5)], 'rewind'),
			],
		},
		session: undefined,
		selected: undefined,
		failures_only: false,
	});

	expect(out).toMatch(/class="trace-span check failed"/);
	expect(out).toContain('✗ check');
	expect(out).toContain('Changes undone');
	// The second run was also run again, and was rewound.
	expect(out).toContain('Rewound · Run again after a rewind');
});

test('a check span shows its command and exit code', () => {
	const detail: TraceSpanDetail = {
		...span(1, {
			kind: 'check',
			name: 'check',
			failed: true,
			exit_code: 1,
			error_text: 'boom',
		}),
		turn_id: 't',
		turn_ordinal: 0,
		call_id: null,
		arguments: 'pnpm test',
		output: 'boom',
		stop_reason: null,
		truncated: false,
	};

	const out = html(TraceDetail, { span: detail });

	expect(out).toContain('check command');
	expect(out).toContain('Command');
	expect(out).toContain('pnpm test');
	expect(out).toContain('Exit code');
});

test('a span shows its error, arguments, exit code, tokens, cost and output', () => {
	const detail: TraceSpanDetail = {
		...span(1, {
			name: 'run_command',
			failed: true,
			error_text: 'Exit code 2.',
			exit_code: 2,
			input_tokens: 1200,
			output_tokens: 30,
			cache_read_tokens: 0,
			cost_usd: 0.02,
		}),
		turn_id: 't',
		turn_ordinal: 0,
		call_id: 'c',
		arguments: '{"command":"<b>x</b>","timeout_seconds":30}',
		output: 'Exit code 2.\nfull output',
		stop_reason: null,
		truncated: true,
	};

	const out = html(TraceDetail, { span: detail });

	expect(out).toContain('✗ run_command');
	expect(out).toContain('Exit code');
	expect(out).toContain('1.2k in');
	expect(out).toContain('$0.02');
	expect(out).toContain('full output');
	// JSON tokens retain the stored text, including literal markup.
	expect(out).toContain(
		'<span class="tok-string">"&lt;b>x&lt;/b>"</span>',
	);
	expect(out).toContain('<span class="tok-number">30</span>');
	expect(out).toContain('cut this record');
});
