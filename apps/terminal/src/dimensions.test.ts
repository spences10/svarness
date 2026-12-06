import { Conversation, type ChatModel } from '@svarness/core';
import { expect, test } from 'bun:test';
import { testRender } from 'opentui-svelte';
import App from './app.svelte';
import { Settings } from './settings.svelte';
import { clip_label } from './status';
import { retry_frame_waits } from './test-frames';

const model: ChatModel = {
	async reply({ on_event }) {
		on_event({
			type: 'text',
			delta: 'done\n\n| a | b |\n|---|---|\n| 1 | 2 |',
		});
	},
};

test('many markdown replies share one resize listener', async () => {
	const chat = new Conversation({ model });

	const ui = await testRender(App, {
		width: 84,
		height: 24,
		kittyKeyboard: true,
		props: {
			conversation: chat,
			mode: 'Offline',
			settings: new Settings(),
		},
	});

	retry_frame_waits(ui);

	try {
		await ui.renderOnce();

		const before = ui.renderer.listenerCount('resize');

		for (let i = 0; i < 15; i++) {
			await ui.mockInput.typeText(`go ${i}`);
			ui.mockInput.pressEnter();

			await ui.waitForFrame(
				(s) =>
					chat.phase === 'idle' &&
					chat.messages.length === 2 * (i + 1) &&
					s.includes('done'),
			);
		}

		expect(ui.renderer.listenerCount('resize')).toBe(before);
	} finally {
		await ui.dispose();
		chat.dispose();
	}
});

test('clip_label fits a label to its columns with an ellipsis', () => {
	expect(clip_label('fireworks/deepseek', 40)).toBe(
		'fireworks/deepseek',
	);
	expect(clip_label('fireworks/deepseek', 10)).toBe('fireworks…');
	expect(clip_label('fireworks/deepseek', 0)).toBe('');
});
