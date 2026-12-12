import { context_text } from '@svarness/app/agent/commands';
import { create_usage_source } from '@svarness/app/usage-source.svelte';
import { usage_notice } from '@svarness/app/usage-text';
import {
	Conversation,
	Widget,
	type WidgetValue,
} from '@svarness/core';
import { MarkdownDocument } from '@svarness/markdown';
import { until } from '@svarness/test-support';
import { notice_parts, notice_text, themes } from '@svarness/view';
import { testRender } from 'opentui-svelte';
import { flushSync } from 'svelte';
import { expect, test } from 'vite-plus/test';
import TestHost from '../directives/test-host.svelte';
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
	const chat = new Conversation({ model: { async reply() {} } });
	let reads = 0;

	const source = create_usage_source(chat, {
		usage() {
			reads++;

			return usage();
		},
	});

	chat.phase = 'replying';
	const widget = new Widget(1, source, {});

	try {
		expect(widget.value.text).toBe(summary);
		flushSync();
		chat.phase = 'checking';
		flushSync();
		expect(reads).toBe(1);
		chat.phase = 'idle';
		flushSync();
		expect(reads).toBe(2);
	} finally {
		widget.stop();
		chat.dispose();
	}
});

test('the usage directive reads once, the live and restored widgets render their own readings', async () => {
	const chat = new Conversation({ model: { async reply() {} } });
	const stop = new AbortController();
	const values: WidgetValue[] = [];
	const source = create_usage_source(chat, { usage });
	await source.start({}, (value) => values.push(value), stop.signal);
	await until(() => values.length > 0);
	stop.abort();
	chat.dispose();
	expect(values[0]).toEqual({
		status: 'ok',
		text: summary,
		data: { scope: 'session', totals },
	});

	let reads = 0;
	const saved = 'This session: 9 turns, 10 requests';

	const ui = await testRender(TestHost, {
		width: 110,
		height: 18,
		props: {
			theme: themes[0],
			node: MarkdownDocument.parse(
				'::usage(scope=session)\n\n::widget(id=1)\n\n::widget(id=2)',
			).root,
			data: {
				usage() {
					reads++;

					return usage();
				},
			},
			parts: {
				changes: () => undefined,
				command: () => undefined,
				check: () => undefined,
				view: () => undefined,
				diff_lines: () => 12,
				pin: () => {},
				owns: () => true,
				widget: (id: number) => ({
					id,
					source: 'usage',
					args: {},
					updated_at: 0,
					live: id === 1,
					value: id === 1 ? values[0] : { status: 'ok', text: saved },
				}),
			},
		},
	});

	try {
		await ui.renderOnce();
		const frame = ui.captureCharFrame();
		expect(frame.split(summary)).toHaveLength(3);
		expect(frame).toContain(saved);
		expect(reads).toBe(1);
	} finally {
		await ui.dispose();
	}
});

for (const width of [44, 110]) {
	test(`usage totals, failures and context bars render at ${width} columns`, async () => {
		const lines = usage_notice({ usage });
		expect(notice_text(lines)).toStartWith(summary);
		expect(lines[0][0].role).toBe('heading');
		expect(lines[1][1].role).toBe('failure');

		const context = context_text(
			{
				agent_info: () => ({ files: [], skills: [], warnings: [] }),
				context_breakdown: () => ({
					used: 400,
					estimated: 380,
					parts: [{ label: 'Replies', tokens: 400 }],
				}),
			},
			true,
		);

		const ui = await testRender(NoticeBox, {
			width,
			height: 30,
			props: {
				notice: [...lines, ...notice_parts(context)],
				theme: themes[0],
			},
		});

		try {
			await ui.renderOnce();
			const frame = ui.captureCharFrame().replace(/\s+/g, ' ');
			expect(frame).toContain(summary);
			expect(frame).toContain('This workspace');
			expect(frame).toContain('Top tools · read x1 (1 failed) 12ms');
			expect(frame).toContain('████████████ 400 Replies');
		} finally {
			await ui.dispose();
		}
	});
}
