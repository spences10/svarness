import { Settings } from '@svarness/app/settings/settings.svelte';
import { clip_label } from '@svarness/app/status';
import { Conversation } from '@svarness/core';
import type { ChatModel } from '@svarness/domain';
import { until } from '@svarness/test-support';
import { testRender } from 'opentui-svelte';
import { expect, test } from 'vite-plus/test';
import App from './app.svelte';
import { retry_frame_waits } from './test/frames.ts';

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

// The row above the composer's border is empty at a normal height and gone
// on a short terminal. A reply long enough to fill the transcript puts text
// directly above it when there is no gap.
async function rows_above_composer(height: number) {
	const chat = new Conversation({
		model: {
			async reply({ on_event }) {
				on_event({
					type: 'text',
					delta: Array.from(
						{ length: 80 },
						(_, i) => `line ${i}`,
					).join('\n\n'),
				});
			},
		},
	});

	const ui = retry_frame_waits(
		await testRender(App, {
			width: 84,
			height,
			kittyKeyboard: true,
			props: {
				conversation: chat,
				mode: 'Offline',
				settings: new Settings(),
			},
		}),
	);

	try {
		await ui.mockInput.typeText('hi');
		ui.mockInput.pressEnter();
		await until(() => chat.messages.length === 2);
		await ui.renderOnce();
		const lines = ui.captureCharFrame().split('\n');
		const top = lines.findIndex((line) => line.includes('╭'));

		return { above: lines[top - 1], top };
	} finally {
		await ui.dispose();
		chat.dispose();
	}
}

test('one empty row sits above the composer at a normal height', async () => {
	const { above, top } = await rows_above_composer(30);

	expect(top).toBeGreaterThan(0);
	expect(above.trim()).toBe('');
});

test('the gap is dropped on a short terminal', async () => {
	const { above, top } = await rows_above_composer(20);

	expect(top).toBeGreaterThan(0);
	expect(above.trim()).not.toBe('');
});
