import { Conversation } from '@svarness/core';
import { expect, test } from 'vite-plus/test';
import { click_on, render_transcript } from './test-transcript.ts';

test.each([44, 110])(
	'typing and pasting after transcript clicks resume at the draft caret at %i columns',
	async (width) => {
		await using ui = await render_transcript({
			width,
			messages: [
				{
					role: 'assistant',
					text: 'Done.',
					thinking: { text: 'Review notes', started_at: 0, ms: 1000 },
				},
			],
		});

		const keys = ui.mockInput;
		await keys.typeText('Try !');
		keys.pressArrow('left');
		await click_on(ui, await ui.frame('Try !'), 'Thought for');
		await ui.frame('▾ Thought for');

		keys.pressArrow('left');
		await keys.typeText('Écho');
		await ui.renderOnce();
		expect(ui.captureCharFrame()).toContain('Try Écho!');

		await click_on(ui, ui.captureCharFrame(), 'Thought for');
		await keys.pasteBracketedText(' again');
		await ui.renderOnce();
		expect(ui.captureCharFrame()).toContain('Try Écho again!');
	},
);

test.each([44, 110])(
	'thinking stays between tools during streaming and after restore at %i columns',
	async (width) => {
		const tools = Promise.withResolvers<void>();
		const finish = Promise.withResolvers<void>();

		const chat = new Conversation({
			model: {
				async reply({ on_event }) {
					on_event({
						type: 'thinking',
						delta: 'Plan.\nFind config.',
					});
					await tools.promise;
					on_event({
						type: 'tool_start',
						call_id: '1',
						name: 'read',
					});
					on_event({
						type: 'read',
						path: 'config.ts',
						failed: false,
					});
					on_event({ type: 'thinking', delta: 'Check.\nRun tests.' });
					on_event({
						type: 'tool_start',
						call_id: '2',
						name: 'test_suite',
					});
					on_event({
						type: 'tool_end',
						name: 'test_suite',
						call_id: '2',
						started_at: 2,
						ended_at: 9,
						is_error: false,
						result_bytes: 0,
						detail: { arguments: '{}', output: '', expandable: true },
					});
					on_event({ type: 'thinking', delta: 'Summarise.' });
					await finish.promise;
					on_event({ type: 'text', delta: 'Finished.' });
				},
			},
		});

		await using ui = await render_transcript({ chat, width });
		const sent = chat.send('Check config');

		const order =
			/Find config\..*Read config\.ts.*Run tests\..*test_suite.*Summarise\./s;

		try {
			await click_on(
				ui,
				await ui.frame('Find config.'),
				'Find config.',
			);
			await ui.waitForFrame(
				(frame) =>
					frame.includes('Plan.') && frame.includes('Find config.'),
			);
			tools.resolve();
			const live = await ui.frame('Summarise.');
			expect(live).toContain('Plan.');
			expect(live).not.toContain('Check.');
			expect(live).toMatch(order);
			expect(live.match(/Thought for/g)).toHaveLength(2);
			expect(live.match(/Thinking…/g)).toHaveLength(1);
		} finally {
			tools.resolve();
			finish.resolve();
			await sent;
		}

		chat.restore(chat.messages);
		const frame = await ui.frame('Finished.');
		expect(frame).toMatch(order);
		expect(frame.match(/Thought for/g)).toHaveLength(3);
		expect(frame).not.toContain('::thinking');
	},
);

test('clicking the Thinking header opens the reasoning without selecting text', async () => {
	const { promise, resolve } = Promise.withResolvers<void>();

	const chat = new Conversation({
		model: {
			async reply({ on_event }) {
				on_event({
					type: 'thinking',
					delta: 'Read the file.\nCheck the result.',
				});
				await promise;
				on_event({ type: 'text', delta: 'Done' });
			},
		},
	});

	await using ui = await render_transcript({
		chat,
		width: 84,
		height: 24,
	});

	const sent = chat.send('why');

	try {
		const lines = (await ui.frame('▸ Thinking…')).split('\n');

		const row = lines.findIndex((line) =>
			line.includes('▸ Thinking…'),
		);

		const x = lines[row].indexOf('Thinking');

		await ui.mockMouse.doubleClick(x, row);
		expect(ui.renderer.hasSelection).toBe(false);
		await ui.mockMouse.click(x, row);
		expect(await ui.frame('Read the file.')).toContain('▾ Thinking…');
		expect(ui.renderer.hasSelection).toBe(false);
	} finally {
		resolve();
		await sent;
	}
});
