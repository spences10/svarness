import type { WidgetRecord, WidgetValue } from '@svarness/core';
import { directive_data_key } from '@svarness/ui';
import { render } from 'svelte/server';
import { expect, test, vi } from 'vite-plus/test';
import { transcript } from './test/transcript.ts';
import WidgetHost from './test/widget-host.svelte';

const tail = 'a\nb\nlast line';
const output = `before\n${tail}`;

const check = (exit_code: number | null, log = output) => ({
	text: '::check',
	check: { command: 'verify', exitCode: exit_code, output: log },
});

test.each([0, 1, null])(
	'compact checks keep the verdict and failure tail, Expanded shows the log (exit %s)',
	(exit_code) => {
		const message = check(exit_code);
		const closed = transcript(message);
		expect(closed).toContain('aria-expanded="false"');
		expect(closed).toContain(
			exit_code === null ? 'no exit code' : `exit ${exit_code}`,
		);
		expect(closed).not.toContain('before');

		if (exit_code === 0) expect(closed).not.toContain('last line');
		else expect(closed).toContain(tail);

		expect(transcript(message, false)).toContain(output);
	},
);

test('check colours survive folding and resets without exposing terminal controls', () => {
	const message = check(
		1,
		'\x1b[2K\x1b[31mbefore\na\nb\nlast line\x1b[39m!\n',
	);

	for (const compact of [true, false]) {
		const html = transcript(message, compact).replace(
			/<!--[\s\S]*?-->/g,
			'',
		);

		expect(html).not.toContain('\x1b');
		expect(html).toMatch(
			/color:var\(--danger\)">[^<]*last line<\/span><span>!/,
		);
	}
});

test('a single long failure line folds, but a short one has no empty toggle', () => {
	const short = transcript(check(1, 'short\n'));
	expect(short).toContain('short');
	expect(short).not.toContain('aria-expanded');

	const line = 'error: ' + 'x'.repeat(500) + ' end';
	const message = check(1, `\x1b[1;31m${line}\x1b[0m`);
	const clipped = transcript(message);
	expect(clipped).toContain('aria-expanded="false"');
	expect(clipped).toContain('color:var(--danger);font-weight:700');
	expect(clipped).toContain('error: ');
	expect(clipped).not.toContain(' end');
	expect(transcript(message, false)).toContain(line);
});

function widget_record(
	source: string,
	value: WidgetValue,
): WidgetRecord {
	return { id: 1, args: {}, source, updated_at: 0, value };
}

const check_widget = (value: WidgetValue) => ({
	text: '::widget(id=1)',
	widgets: [{ ...widget_record('check', value), live: false }],
});

test.each(['ok', 'error'] as const)(
	'a saved failed check with status %s shows the verdict and log',
	(status) => {
		const message = check_widget({
			status,
			text: 'raw receipt',
			data: { command: 'verify', exit_code: 4, output },
		});

		const card = transcript(message);
		expect(card).toContain('var(--danger)');
		expect(card).not.toContain('var(--success)');
		expect(card).toContain('▸ Check failed · exit 4');
		expect(card).not.toContain('pin ^P');
		expect(card).toContain(tail);
		expect(card).not.toContain('before');
		expect(card).not.toContain('raw receipt');
		expect(transcript(message, false)).toContain(output);
	},
);

test('a check widget without a result shows the error text', () => {
	const text = 'No check configured';
	const message = check_widget({ status: 'error', text });
	expect(transcript(message)).toContain(text);
});

test('a live usage widget draws the emitted totals without reading usage again', () => {
	const usage = vi.fn();

	const widget = widget_record('usage', {
		status: 'ok',
		text: 'Session · emitted totals',
	});

	const html = render(WidgetHost, {
		props: { widget },
		context: new Map([[directive_data_key, { usage }]]),
	}).body;

	expect(html).toContain(widget.value.text);
	expect(usage).not.toHaveBeenCalled();
});
