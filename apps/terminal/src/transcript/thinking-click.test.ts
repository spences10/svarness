import { Conversation } from '@svarness/core';
import { expect, test } from 'vite-plus/test';
import { render_transcript } from './test-transcript.ts';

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
