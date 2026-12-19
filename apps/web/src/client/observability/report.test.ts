import { observability_hash } from '@svarness/presentation';
import { render } from 'svelte/server';
import { expect, test } from 'vite-plus/test';
import { parse_hash, report_days } from './report.ts';
import Sessions from './sessions.svelte';
import Tools from './tools.svelte';

test('parse_hash reads back what observability_hash builds', () => {
	for (const where of [
		{ view: 'overview', range: '7d', search: '', workspace: '' },
		{ view: 'tools', range: '30d', search: '', workspace: '' },
		{
			view: 'sessions',
			range: 'all',
			search: 'a b',
			workspace: '/r',
		},
		{ view: 'sessions', range: '24h', search: '', workspace: '' },
	] as const)
		expect(parse_hash(observability_hash(where))).toEqual(where);
});

test('a terminal trace option is not a dashboard range', () => {
	expect(parse_hash('#/observability/tools?range=trace').range).toBe(
		'7d',
	);
});

test('the daily charts include quiet days between events and at the edges of the window', () => {
	const rows = [
		{ day: '2024-02-28', cost_usd: 0.01, turns: 1 },
		{ day: '2024-03-01', cost_usd: 3, turns: 2 },
	];

	const now = new Date(2024, 2, 2, 12).getTime();
	const week = report_days(rows, '7d', now);

	expect(week).toHaveLength(8);
	expect(week[0]).toEqual({
		day: '2024-02-24',
		cost_usd: 0,
		turns: 0,
	});
	expect(report_days(rows, 'all', now)).toEqual([
		rows[0],
		{ day: '2024-02-29', cost_usd: 0, turns: 0 },
		rows[1],
		{ day: '2024-03-02', cost_usd: 0, turns: 0 },
	]);
});

test('project links use the full workspace and keep the range; shown cost covers only returned sessions', () => {
	const workspace = '/one/repo';

	const { body } = render(Sessions, {
		props: {
			where: parse_hash('#/observability/sessions?range=30d'),
			onfilter: () => {},
			data: {
				workspaces: [workspace, '/two/repo'],
				sessions: [
					{
						workspace,
						session_id: 'abc/def',
						first_at: 10,
						last_at: 20,
						turns: 2,
						tool_calls: 3,
						tool_errors: 1,
						cost_usd: 1.25,
						input_tokens: 100,
						output_tokens: 50,
					},
				],
			},
		},
	});

	expect(body).toContain('repo · /two/repo');
	expect(body).toContain('1 shown · $1.25');
	expect(body).toContain('#/session/abc%2Fdef');
	expect(body).toContain(
		'#/observability/sessions?range=30d&amp;workspace=%2Fone%2Frepo',
	);
});

test('tool totals count calls, not failure samples; each failed call links directly to its trace span', () => {
	const { body } = render(Tools, {
		props: {
			data: {
				tools: [
					{
						name: 'run_command',
						calls: 4,
						errors: 2,
						total_ms: 800,
						p50_ms: 100,
						p95_ms: 500,
						max_ms: 500,
					},
				],
				failures: [
					{
						ts: 1000,
						workspace: '/src/demo',
						tool_name: 'run_command',
						session_id: 'abc',
						turn_id: 'def',
						call_id: 'ghi',
						span_id: 17,
						error_text: '\x1b[33mbad <input>\x1b[0m',
						exit_code: 2,
					},
				],
			},
		},
	});

	expect(body).toContain('2 of 4 calls');
	expect(body).toContain('#/session/abc?span=17');
	expect(body).toContain('exit 2');
	expect(body).toContain('bad &lt;input');
	expect(body).toContain('var(--warning)');
	expect(body).not.toContain('\x1b');
});
