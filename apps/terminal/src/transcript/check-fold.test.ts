import { Conversation, type WidgetValue } from '@svarness/core';
import { expect, test } from 'vite-plus/test';
import { click_on, render_transcript } from './test-transcript.ts';

const output =
	'setup\ncompile\nassertion\nexpected 1\n\x1b[31mgot 2\x1b[39m\n\n';

function failure(
	command: string,
	status: WidgetValue['status'],
): WidgetValue {
	return {
		status,
		text: `Check failed: ${command} (exit 2)`,
		data: { command, exit_code: 2, output },
	};
}

test.each([44, 110])(
	'saved checks expand independently and Ctrl+T shows both logs at %i columns',
	async (width) => {
		const widget = {
			id: 1,
			source: 'check',
			args: {},
			updated_at: 0,
			// A saved widget can say 'ok' despite the failing exit code.
			value: failure('test', 'ok'),
		};

		await using ui = await render_transcript({
			width,
			messages: [
				{
					role: 'assistant',
					text: 'Done.\n\n::check\n\n::widget(id=1)',
					check: { command: 'test', exitCode: 0, output: 'all good' },
					widgets: [widget],
				},
			],
		});

		const frame = await ui.frame('ended');
		expect(frame).toContain('▸ Check passed · exit 0');
		expect(frame).toContain('▸ Check failed · exit 2');
		expect(frame).toContain('assertion');
		expect(frame).toContain('got 2');
		expect(frame).not.toContain('[31m');
		expect(frame).not.toContain('setup');
		expect(frame).not.toContain('all good');

		await click_on(ui, frame, '▸ Check failed');
		const opened = await ui.frame('setup');
		expect(opened).not.toContain('all good');
		await click_on(ui, opened, 'setup');
		const folded = await ui.gone('setup');
		expect(folded).toContain('▸ Check failed');
		expect(folded).toContain('got 2');

		ui.ctrl('t');
		await ui.waitForFrame(
			(s) => s.includes('setup') && s.includes('all good'),
		);
		expect(ui.chat.messages[0].widgets?.[0].value.data).toMatchObject(
			{
				output,
			},
		);
	},
);

test.each([44, 110])(
	'a pinned check refreshes and unpins at %i columns',
	async (width) => {
		let publish: (value: WidgetValue) => void;

		const chat = new Conversation({
			model: { async reply() {} },
			sources: [
				{
					name: 'check',
					args: {},
					description: 'fixture',
					start(_args, emit) {
						publish = emit;
						emit({ status: 'running', text: 'Running job' });
					},
				},
			],
		});

		chat.watch('check');
		await using ui = await render_transcript({ chat, width });
		await ui.frame('Running job');
		publish!(failure('job', 'error'));

		const failed = await ui.frame('Check failed · exit 2');
		expect(failed).not.toContain('setup');

		if (width === 110) {
			expect(failed).toContain('got 2');
			await click_on(ui, failed, '▸ Check failed');
			await ui.frame('setup');
		}

		publish!({
			status: 'ok',
			text: 'Check passed: job (exit 0)',
			data: { command: 'job', exit_code: 0, output: '' },
		});
		const passed = await ui.frame('Check passed · exit 0');
		await click_on(ui, passed, '×');
		await ui.gone('Check passed');
		expect(chat.widgets).toHaveLength(0);
	},
);
