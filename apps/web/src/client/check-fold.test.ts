import type { WidgetRecord } from '@svarness/core';
import { directive_data_key } from '@svarness/ui';
import { render } from 'svelte/server';
import { expect, test, vi } from 'vite-plus/test';
import type { WireMessage } from '../wire/index.ts';
import WidgetHost from './test/widget-host.svelte';
import Transcript from './transcript.svelte';

function transcript(message: Partial<WireMessage>, compact = true) {
	return render(Transcript, {
		props: {
			compact,
			busy: false,
			messages: [
				{ key: 1, role: 'assistant', text: '::check', ...message },
			],
		},
	}).body;
}

const output = 'before\na\nb\nlast line';

test('compact checks keep the verdict and tail, Expanded shows both logs', () => {
	for (const exit_code of [0, 1, null]) {
		const check = { command: 'verify', exitCode: exit_code, output };
		const closed = transcript({ check });
		expect(closed).toContain('aria-expanded="false"');
		expect(closed).toContain(
			exit_code === null ? 'no exit code' : `exit ${exit_code}`,
		);
		expect(closed).not.toContain('before');
		expect(closed.includes('last line')).toBe(exit_code !== 0);
		expect(transcript({ check }, false)).toContain(output);
	}
});

test('a single long failure line folds, but a short one has no empty toggle', () => {
	const check = { command: 'verify', exitCode: 1, output: 'short\n' };
	const short = transcript({ check });
	expect(short).toContain('short');
	expect(short).not.toContain('aria-expanded');
	check.output = 'error: ' + 'x'.repeat(500) + ' end';
	const clipped = transcript({ check });
	expect(clipped).toContain('aria-expanded="false"');
	expect(clipped).toContain('error: ');
	expect(clipped).not.toContain(' end');
	expect(transcript({ check }, false)).toContain(check.output);
});

test.each(['ok', 'error'] as const)(
	'a failed check with status %s is red, not a generic error',
	(status) => {
		const widget: WidgetRecord = {
			id: 1,
			args: {},
			source: 'check',
			updated_at: 0,
			value: {
				status,
				text: 'raw receipt',
				data: { command: 'verify', exit_code: 4, output },
			},
		};

		const message = { text: '::widget(id=1)', widgets: [widget] };
		const card = transcript(message);
		expect(card).toContain('border-left:1px solid var(--danger)');
		expect(card).not.toContain('var(--success)');
		expect(card).toContain('▸ Check failed · exit 4');
		expect(card).toContain('pin ^P');
		expect(card).toContain('last line');
		expect(card).not.toContain('before');
		expect(card).not.toContain('raw receipt');
		expect(transcript(message, false)).toContain(output);
		widget.value = { status: 'error', text: 'No check configured' };
		expect(transcript(message)).toContain('No check configured');
	},
);

test('a live usage widget draws the emitted totals without reading usage again', () => {
	const usage = vi.fn();

	const widget: WidgetRecord = {
		id: 2,
		args: {},
		source: 'usage',
		updated_at: 0,
		value: { status: 'ok', text: 'Session · emitted totals' },
	};

	const context = new Map([[directive_data_key, { usage }]]);

	const html = render(WidgetHost, {
		props: { widget },
		context,
	}).body;

	expect(html).toContain(widget.value.text);
	expect(usage).not.toHaveBeenCalled();
});
