import { Conversation, type WidgetValue } from '@svarness/core';
import { testRender } from 'opentui-svelte';
import { expect, test } from 'vite-plus/test';
import App from '../app.svelte';

const output = 'setup\ncompile\nassertion\nexpected 1\ngot 2\n\n';

const mount = (conversation: Conversation, width: number) =>
	testRender(App, {
		width,
		height: 40,
		kittyKeyboard: true,
		props: { conversation, mode: 'Offline fixture' },
	});

async function click(
	ui: Awaited<ReturnType<typeof mount>>,
	label: string,
) {
	const frame = await ui.waitForFrame((s) => s.includes(label));
	const rows = frame.split('\n');
	const row = rows.findIndex((line) => line.includes(label));
	await ui.mockMouse.click(rows[row].indexOf(label), row);
}

test.each([44, 110])(
	'saved checks expand independently and Ctrl+T shows both logs at %i columns',
	async (width) => {
		const chat = new Conversation({ model: { async reply() {} } });
		chat.restore([
			{
				role: 'assistant',
				text: 'Done.\n\n::check\n\n::widget(id=1)',
				check: { command: 'test', exitCode: 0, output: 'all good' },
				widgets: [
					{
						id: 1,
						source: 'check',
						args: {},
						updated_at: 0,
						value: {
							status: 'ok',
							text: 'Check failed: test (exit 2)',
							data: { command: 'test', exit_code: 2, output },
						},
					},
				],
			},
		]);
		const ui = await mount(chat, width);

		try {
			const frame = await ui.waitForFrame((s) => s.includes('ended'));
			expect(frame).toContain('▸ Check passed · exit 0');
			expect(frame).toContain('▸ Check failed · exit 2');
			expect(frame).toContain('assertion');
			expect(frame).toContain('got 2');
			expect(frame).not.toContain('setup');
			expect(frame).not.toContain('all good');
			await click(ui, '▸ Check failed');

			const opened = await ui.waitForFrame((s) =>
				s.includes('setup'),
			);

			expect(opened).not.toContain('all good');
			await click(ui, '▾ Check failed');
			await ui.waitForFrame((s) => !s.includes('setup'));
			ui.mockInput.pressKey('t', { ctrl: true });
			await ui.waitForFrame(
				(s) => s.includes('setup') && s.includes('all good'),
			);
			expect(chat.messages[0].widgets?.[0].value.data).toMatchObject({
				output,
			});
		} finally {
			await ui.dispose();
			chat.dispose();
		}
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
		const ui = await mount(chat, width);

		try {
			await ui.waitForFrame((s) => s.includes('Running job'));
			publish!({
				status: 'error',
				text: 'Check failed: job (exit 2)',
				data: { command: 'job', exit_code: 2, output },
			});

			const failed = await ui.waitForFrame((s) =>
				s.includes('Check failed · exit 2'),
			);

			expect(failed).not.toContain('setup');

			if (width === 110) {
				expect(failed).toContain('got 2');
				await click(ui, '▸ Check failed');
				await ui.waitForFrame((s) => s.includes('setup'));
			}

			publish!({
				status: 'ok',
				text: 'Check passed: job (exit 0)',
				data: { command: 'job', exit_code: 0, output: '' },
			});
			await ui.waitForFrame((s) =>
				s.includes('Check passed · exit 0'),
			);
			await click(ui, '×');
			await ui.waitForFrame((s) => !s.includes('Check passed'));
			expect(chat.widgets).toHaveLength(0);
		} finally {
			await ui.dispose();
			chat.dispose();
		}
	},
);
