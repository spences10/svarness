import { Conversation, type ReplyEvent } from '@svarness/core';
import { open_observability } from '@svarness/observability';
import { Database } from 'bun:sqlite';
import { expect, test } from 'bun:test';
import { run_command, command_of } from './commands';
import {
	observability_notice,
	type ObservabilityServices,
	parse_range,
	range_completion,
} from './observability-command';
import { themes } from '@svarness/view';
import { testRender } from 'opentui-svelte';
import { RGBA } from 'opentui-svelte/core';
import { notice_parts, type NoticeContent } from './notice';
import NoticeBox from './notice-box.svelte';
import type { AppServices } from './services';
import { Settings } from './settings.svelte';

const now = Date.UTC(2026, 0, 10, 12);

const store = () =>
	open_observability(new Database(':memory:'), {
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

const request = (ended_at: number): ReplyEvent => ({
	type: 'request',
	provider: 'p',
	model: 'm',
	started_at: ended_at - 2000,
	ended_at,
	stop_reason: 'stop',
	input_tokens: 1200,
	output_tokens: 300,
	cache_read_tokens: 0,
	cache_write_tokens: 0,
	cost_usd: 0.5,
});

function seeded() {
	const log = store();
	const where = { workspace: '/w', session_id: 'abcdef123456' };
	const hour = 3_600_000;

	log.record(where, 0, request(now - hour));
	log.record(where, 0, tool('read', now - hour + 10, 100));
	log.record(
		where,
		0,
		tool('run_command', now - hour + 20, 5000, 'Exit code 1.\nboom'),
	);
	log.end_turn();
	// Older than a day: only the wider ranges count it.
	log.record(where, 1, tool('read', now - 3 * 24 * hour, 40));
	log.end_turn();

	return log;
}

const services = (
	observability: AppServices['observability'],
	web_url?: string,
): ObservabilityServices => ({
	observability,
	web_url: () => web_url,
});

const visible = (notice: NoticeContent) => notice_parts(notice).map(parts => parts.map(p => p.text).join('')).join('\n');
const observability_text = (...args: Parameters<typeof observability_notice>) => visible(observability_notice(...args));

test('an empty log says nothing was recorded and how to open the twin', () => {
	const text = observability_text(services(store()), '', now);

	expect(text).toBe(
		[
			'Observability · Last 7 days',
			'  Nothing was recorded in this range.',
			'Browser twin',
			'  Not running. /web starts it; the Observability page shows the same views.',
		].join('\n'),
	);
});

test('no log says it is unavailable', () => {
	expect(observability_text(services(undefined), '', now)).toBe(
		'The observability log is not available.',
	);
});

test('a seeded log shows the overview, the tools table and the failures', () => {
	const text = observability_text(services(seeded()), '24h', now);

	expect(text).toContain('Observability · Last 24 hours');
	expect(text).toContain(
		'Turns 1 · Requests 1 · Tool calls 2 · Failed 1 (50%) · $0.50',
	);
	expect(text).toContain('1.2k in / 300 out');
	expect(text).toContain('Model latency · p50 2.0s · p95 2.0s');
	expect(text).toMatch(/run_command\s+1\s+1\s+5\.0s\s+5\.0s\s+5\.0s/);
	expect(text).toMatch(/read\s+1\s+0\s+100ms/);
	expect(text).toContain(
		'59m ago · run_command · Exit code 1. · abcdef12',
	);
	expect(text).toContain('Not running. /web starts it');
});

test('the range changes what is counted', () => {
	const log = seeded();

	expect(observability_text(services(log), '24h', now)).toContain(
		'Tool calls 2',
	);
	expect(observability_text(services(log), 'all', now)).toContain(
		'Tool calls 3',
	);
});

test('with the twin running, the page and trace URLs follow the range', () => {
	const base = 'http://127.0.0.1:9/?token=t';

	const text = observability_text(
		services(seeded(), base),
		'30d',
		now,
	);

	expect(text).toContain(
		`Overview  ${base}#/observability/overview?range=30d`,
	);
	expect(text).toContain(
		`Tools     ${base}#/observability/tools?range=30d`,
	);
	expect(text).toContain(
		`Trace abcdef12  ${base}#/session/abcdef123456`,
	);

	expect(
		observability_text(services(seeded(), base), '', now),
	).toContain(`${base}#/observability/overview\n`);
});

test('the range argument is parsed and a bad one is refused', () => {
	expect(parse_range('')).toBe('7d');
	expect(parse_range(' all ')).toBe('all');
	expect(() => parse_range('1y')).toThrow(
		'Usage: /observability [24h|7d|30d|all]',
	);
});

test('Tab completes the ranges after the command', () => {
	expect(range_completion('/observability')).toBeUndefined();
	expect(
		range_completion('/observability ')?.options.map((o) => o.id),
	).toEqual(['24h', '7d', '30d', 'all']);
	expect(
		range_completion('/observability 2')?.options.map((o) => o.id),
	).toEqual(['24h']);
	expect(range_completion('/observability 7d')).toBeUndefined();
	expect(range_completion('/usage ')).toBeUndefined();
});

test('/observability is a registered command that runs through run_command', async () => {
	expect(command_of('/observability 7d')?.id).toBe('observability');

	// SAFETY: /observability reads only observability and web_url.
	const app = services(store()) as AppServices;

	const result = await run_command(
		'/observability all',
		new Conversation({ model: { async reply() {} } }),
		new Settings(),
		app,
	);

	expect(result).toMatchObject({ kind: 'message' });
	expect(result.kind === 'message' && result.text).toContain(
		'All time',
	);
});
