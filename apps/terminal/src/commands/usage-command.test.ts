import { breakdown_text } from '@svarness/app/agent/commands';
import { open_test_session } from '@svarness/app/test/session';
import { create_usage_source } from '@svarness/app/widgets/usage-source.svelte';
import { usage_notice } from '@svarness/app/usage-text';
import {
	notice_parts,
	notice_text,
	themes,
} from '@svarness/presentation';
import { testRender } from 'opentui-svelte';
import { flushSync } from 'svelte';
import { expect, onTestFinished, test, vi } from 'vite-plus/test';
import App from '../app.svelte';
import { frame_with } from '../test/frames.ts';
import NoticeBox from '../transcript/notice-box.svelte';

const totals = {
	turns: 1,
	requests: 1,
	tools: 1,
	tool_errors: 1,
	input_tokens: 1200,
	output_tokens: 50,
	cache_read_tokens: 0,
	cost_usd: 0.012,
	duration_ms: 2000,
};

const usage = () => ({
	totals,
	tools: [{ name: 'read', calls: 1, errors: 1, avg_ms: 12 }],
});

const summary =
	'This session · 1 turn · 1 request · 1 tool call (1 failed) · 1.2k in / 50 out · $0.01 · 2.0s';

test('a usage widget started mid-reply reads immediately and refreshes only at idle', () => {
	const { chat, sources, close } = open_test_session();
	onTestFinished(close);
	const read = vi.fn(usage);
	sources.push(create_usage_source(chat, { usage: read }));

	chat.phase = 'replying';
	const widget = chat.watch('usage');
	expect(widget.value).toEqual({
		status: 'ok',
		text: summary,
		data: { scope: 'session', totals },
	});
	flushSync();
	chat.phase = 'checking';
	flushSync();
	expect(read).toHaveBeenCalledTimes(1);
	chat.phase = 'idle';
	flushSync();
	expect(read).toHaveBeenCalledTimes(2);

	const started_idle = chat.watch('usage');
	flushSync();
	expect(started_idle.value).toEqual(widget.value);
});

test('the usage directive reads once, the live and restored widgets render their own readings', async () => {
	const s = open_test_session({
		async reply({ on_event, widgets }) {
			on_event({ type: 'text', delta: '::usage(scope=session)' });
			await widgets?.watch('usage', {});
		},
	});

	onTestFinished(s.close);
	s.sources.push(create_usage_source(s.chat, { usage }));

	const saved = 'This session: 9 turns, 10 requests';
	s.chat.restore([
		{
			role: 'assistant',
			text: '::widget(id=1)',
			widgets: [
				{
					id: 1,
					source: 'usage',
					args: {},
					updated_at: 0,
					value: { status: 'ok', text: saved },
				},
			],
		},
	]);
	await s.chat.send('usage');

	const read = vi.fn(usage);

	const ui = await testRender(App, {
		width: 110,
		height: 32,
		props: {
			conversation: s.chat,
			mode: 'Offline fixture',
			services: { ...s.session.services, usage: read },
		},
	});

	try {
		await ui.renderOnce();
		const frame = ui.captureCharFrame();
		expect(frame.split(summary)).toHaveLength(3);
		expect(frame).toContain(saved);
		expect(read).toHaveBeenCalledTimes(1);
	} finally {
		await ui.dispose();
	}
});

test('the usage notice labels totals and marks failed tools', () => {
	const lines = usage_notice({ usage });
	expect(notice_text(lines)).toStartWith(summary);
	expect(lines.flat()).toContainEqual({
		text: 'This session',
		role: 'heading',
	});
	expect(lines.flat()).toContainEqual({
		text: 'read x1 (1 failed) 12ms',
		role: 'failure',
	});
});

for (const width of [44, 110]) {
	test(`usage totals, failures and context bars render at ${width} columns`, async () => {
		const context = breakdown_text({
			used: 400,
			estimated: 380,
			parts: [{ label: 'Replies', tokens: 400 }],
		});

		const notice = [
			...usage_notice(
				{
					usage: () => ({
						...usage(),
						totals: { ...totals, cache_read_tokens: 1500 },
					}),
					session_name: () => 'Review',
					usage_models: () => [
						{
							provider: 'p',
							model: 'small',
							cache_write_tokens: 300,
							cost_usd: 0.012,
						},
					],
				},
				[
					{
						role: 'assistant',
						text: '',
						telemetry: {
							tools: [],
							requests: [
								{
									...totals,
									model: 'small',
									provider: 'p',
									started_at: 0,
									ended_at: 1,
									context_window: 4800,
									cache_write_tokens: 0,
								},
							],
						},
					},
				],
			),
			...notice_parts(context),
		];

		const ui = await testRender(NoticeBox, {
			width,
			height: 30,
			props: { notice, theme: themes[0] },
		});

		try {
			await ui.renderOnce();
			const rows = ui.captureCharFrame().split('\n');

			const columns = rows
				.map((row) => row.search(/[█░]{20}/))
				.filter((cell) => cell >= 0);

			expect(columns).toHaveLength(8);
			expect(new Set(columns).size).toBe(1);
			const frame = rows.join(' ').replace(/\s+/g, ' ');
			expect(frame).toContain(summary);
			expect(frame).toContain('Review · p/small');
			expect(frame).toMatch(/Context .*25%/);
			expect(frame).toContain('Cache hits ██████████░░░░░░░░░░ 50%');
			expect(frame).toContain('p/small ████████████████████ 0.012');
			expect(frame).toContain('read ████████████████████ 1');
			expect(frame).toContain('read x1 (1 failed) 12ms');
			expect(frame).toContain('████████████ 400 Replies');
			expect(frame).toContain('▸ This workspace');
			expect(frame).not.toContain('Top tools · read x1');

			const row = rows.findIndex((line) =>
				line.includes('This workspace'),
			);

			await ui.mockMouse.click(3, row);
			const opened = await frame_with(ui, 'Top tools · read x1');
			expect(opened).toContain('▾ This workspace');
		} finally {
			await ui.dispose();
		}
	});
}
