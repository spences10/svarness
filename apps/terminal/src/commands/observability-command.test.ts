import { command_of } from '@svarness/app/commands/commands';
import {
	notice_width,
	observability_notice,
	type ObservabilityServices,
	parse_range,
	range_completion,
	table_name,
} from '@svarness/app/commands/observability-command';
import { run_command } from '@svarness/app/commands/run';
import { notice_parts, notice_text, themes } from '@svarness/view';
import type { AppServices } from '@svarness/app/services';
import { Settings } from '@svarness/app/settings/settings.svelte';
import { string_width } from '@svarness/app/string-width';
import { Conversation, type ReplyEvent } from '@svarness/core';
import { open_observability } from '@svarness/observability';
import { open_database } from '@svarness/sqlite';
import { testRender } from 'opentui-svelte';
import { expect, test } from 'vite-plus/test';
import App from '../app.svelte';
import NoticeBox from '../transcript/notice-box.svelte';

const now = Date.UTC(2026, 0, 10, 12);

const store = () =>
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

const observability_text = (
	...args: Parameters<typeof observability_notice>
) => notice_text(observability_notice(...args));

test('an empty log says nothing was recorded and how to open the twin', () => {
	const text = observability_text(services(store()), '', now);

	expect(text).toBe(
		[
			'Observability · Last 7 days',
			'Nothing was recorded in this range.',
			'Browser twin: /web starts it.',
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
	expect(text).toContain('59m ago · run_command · Exit code 1. boom');
	expect(text).toContain('Browser twin: /web starts it.');
});

test('a long failure error wraps onto indented lines instead of being cut', () => {
	const log = store();
	const where = { workspace: '/w', session_id: 'abcdef123456' };

	const error =
		'Codemode script: tools.edit_file does not exist. Available tools are read, write, edit, run_command and grep, so call tools.edit instead.';

	log.record(where, 0, tool('codemode', now, 200, error));
	log.record(where, 0, request(now));
	log.end_turn();

	const lines = observability_text(services(log), '24h', now).split(
		'\n',
	);

	const at = lines.findIndex((l) => l.includes('codemode ·'));

	expect(lines[at]).toContain('tools.edit_file does not exist.');
	expect(lines[at + 1]).toMatch(/^ {2}\S/);
	expect(lines.join('\n')).toContain('call tools.edit instead.');
	expect(lines.join('\n')).not.toContain('abcdef12');
});

function long_failure() {
	const log = store();
	const where = { workspace: '/w', session_id: 'abcdef123456' };

	const error =
		'Codemode script: tools.edit_file does not exist. Available tools are read, write, edit, run_command and grep, so call tools.edit instead.';

	log.record(where, 0, tool('codemode', now, 200, error));
	log.record(where, 0, request(now));
	log.end_turn();

	return log;
}

for (const columns of [40, 50, 80, 140, undefined]) {
	test(`failure lines fit ${columns ?? 'an unknown number of'} columns, the first counting its head`, () => {
		const width = notice_width(columns);

		const lines = observability_text(
			services(long_failure()),
			'24h',
			now,
			columns,
		).split('\n');

		const at = lines.findIndex((l) => l.includes('codemode ·'));

		expect(width).toBe(columns ? columns - 6 : 96);

		for (const line of lines.slice(at, at + 3))
			expect(string_width(line)).toBeLessThanOrEqual(width);
	});
}

test('an unbroken wide error wraps, indents and ends at three lines', () => {
	const log = store();
	log.record(
		{ workspace: '/w', session_id: 's1' },
		0,
		tool('read', now, 200, '/src/' + '界'.repeat(100)),
	);
	log.end_turn();

	const text = observability_text(services(log), '24h', now, 40);
	const lines = text.slice(text.indexOf('0s ago')).split('\n');
	expect(lines).toHaveLength(3);
	expect(lines[0]).toBe('0s ago · read ·');
	expect(lines[1]).toStartWith('  /src/界');
	expect(lines[2]).toMatch(/^  界+…$/);

	for (const line of lines)
		expect(string_width(line)).toBeLessThanOrEqual(notice_width(40));
});

test('titles, failed counts and failure rows carry the theme roles', () => {
	const rows = notice_parts(
		observability_notice(services(seeded()), '24h', now, 100),
	);

	const roles = (text: string) =>
		rows
			.flat()
			.filter((p) => p.text.includes(text))
			.map((p) => p.role);

	expect(roles('Observability ·')).toEqual(['heading']);
	expect(roles('Tools, failing first')).toEqual(['heading']);
	expect(roles('Failed 1')).toEqual(['failure']);
	expect(roles('run_command  ')).toEqual(['failure']);
	expect(roles('read  ')).toEqual([undefined]);
	expect(roles('Exit code 1. boom')).toEqual(['failure']);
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

// A busy week: long tool names, five failures across different sessions and
// enough multi-line error text to fill a narrow viewport more than once.
function busy_week() {
	const log = store();

	for (let i = 0; i < 24; i++) {
		const where = {
			workspace: '/w',
			session_id: `session${i}-full-id`,
		};

		const error =
			i < 5
				? `Failure ${i}: the requested file was not found.\nPlease verify its path in the workspace and try again.`
				: undefined;

		log.record(
			where,
			0,
			tool(
				`mcp__example_workspace_tools__action_${i}`,
				now + i,
				200,
				error,
			),
		);
		log.record(where, 0, request(now + i));
		log.end_turn();
	}

	return log;
}

const twin_url = 'http://127.0.0.1:9/?token=t';

for (const [range, query] of [
	['30d', '?range=30d'],
	['', ''],
]) {
	test(`the twin links target the selected range (${range || 'default'}) and full session IDs`, async () => {
		const notice = observability_notice(
			services(busy_week(), twin_url),
			range,
			now + 24,
		);

		const ui = await testRender(NoticeBox, {
			width: 140,
			height: 48,
			props: { notice, theme: themes[0] },
		});

		try {
			await ui.renderOnce();
			const rows = ui.captureCharFrame().split('\n');
			const tools_href = `${twin_url}#/observability/tools${query}`;

			for (const [label, href] of [
				['Overview', `${twin_url}#/observability/overview${query}`],
				['Tools', tools_href],
				...['4', '3', '2'].map((i) => [
					`Trace session${i}`,
					`${twin_url}#/session/session${i}-full-id`,
				]),
				['+19 more → Tools in browser twin', tools_href],
			]) {
				const y = rows.findIndex((row) => row.includes(label));
				expect(y).toBeGreaterThanOrEqual(0);
				expect(ui.renderer.getLinkAt(rows[y].indexOf(label), y)).toBe(
					href,
				);
			}
		} finally {
			await ui.dispose();
		}
	});
}

for (const [width, height] of [
	[40, 24],
	[80, 24],
	[140, 48],
]) {
	test(`the ${width}×${height} transcript opens the report at the summary and scrolls to failures`, async () => {
		const conversation = new Conversation({
			model: { async reply() {} },
		});

		const ui = await testRender(App, {
			width,
			height,
			kittyKeyboard: true,
			props: {
				conversation,
				mode: 'Offline fixture',
				welcome: 'Earlier transcript paragraph.\n\n'.repeat(40),
				// SAFETY: /observability only needs the log and the twin URL.
				services: services(busy_week(), twin_url) as AppServices,
			},
		});

		try {
			await ui.renderOnce();
			await ui.mockInput.typeText('/observability all');
			ui.mockInput.pressEnter();
			await ui.renderOnce();
			const frame = ui.captureCharFrame().replace(/\s+/g, ' ');

			for (const label of [
				'Observability · All time',
				'Turns 24',
				'Requests 24',
				'Tool calls 24',
				'Failed 5',
				'Overview',
				'Tools',
				'Trace session4',
				'Trace session2',
			])
				expect(frame).toContain(label);

			if (width === 140) {
				expect(frame).toContain('+19 more → Tools in browser twin');
				expect(frame).toContain(
					'Failure 0: the requested file was not found.',
				);
			}

			ui.mockInput.pressKey('END', { ctrl: true });
			await ui.renderOnce();
			expect(ui.captureCharFrame()).toContain('Failure 0:');
		} finally {
			await ui.dispose();
			conversation.dispose();
		}
	});
}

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
	expect(
		result.kind === 'message' && notice_text(result.text),
	).toContain('All time');
});

test('table names drop mcp__ and keep the server start and action end', () => {
	const a = table_name('mcp__mcp_omnisearch__search');
	const b = table_name('mcp__mcp_omnisearch__execute');
	const c = table_name('mcp__mcp_sqlite_tools__list_tables');

	expect(a).not.toBe(b);
	expect(c.length).toBeLessThanOrEqual(22);
	expect(c).toStartWith('mcp_sqlite');
	expect(c).toEndWith('_tables');
	expect(table_name('read')).toBe('read');
});

test('the tools table lists failing tools before busier healthy ones', () => {
	const log = store();
	const where = { workspace: '/w', session_id: 's1' };

	for (let i = 0; i < 8; i++)
		for (let n = 0; n < 10 + i; n++)
			log.record(where, 0, tool(`ok_${i}`, now + n, 5));
	log.record(where, 0, tool('broken', now, 5, 'boom'));
	log.record(where, 0, request(now));
	log.end_turn();

	const lines = observability_text(
		services(log),
		'30d',
		now + 100,
	).split('\n');

	const table = lines.slice(
		lines.findIndex((l) => l.startsWith('Tool ')) + 1,
	);

	expect(table[0]).toStartWith('broken');
	expect(table.some((l) => l.startsWith('ok_7'))).toBe(true);
	expect(table.some((l) => l.includes('+4 more'))).toBe(true);
});
