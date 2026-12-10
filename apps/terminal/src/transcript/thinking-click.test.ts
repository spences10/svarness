import { Settings } from '@svarness/app/settings/settings.svelte';
import { Conversation } from '@svarness/core';
import { testRender } from 'opentui-svelte';
import { expect, test } from 'vite-plus/test';
import App from '../app.svelte';

test('clicking the Thinking header toggles it without selecting text, and waiting shows a hint', async () => {
	let finish!: () => void;

	const done = new Promise<void>((resolve) => {
		finish = resolve;
	});

	const chat = new Conversation({
		model: {
			async reply({ on_event }) {
				on_event({ type: 'thinking', delta: '' });
				await done;
				on_event({ type: 'text', delta: 'Done' });
			},
		},
	});

	const ui = await testRender(App, {
		width: 84,
		height: 24,
		kittyKeyboard: true,
		props: {
			conversation: chat,
			mode: 'Offline fixture',
			settings: new Settings(),
		},
	});

	try {
		await ui.waitForFrame((s) => s.includes('SVARNESS'));
		await ui.mockInput.typeText('why');
		ui.mockInput.pressEnter();

		const lines = (
			await ui.waitForFrame((s) => s.includes('▸ Thinking…'))
		).split('\n');

		const row = lines.findIndex((l) => l.includes('▸ Thinking…'));

		// A double click selects a word, which the app would copy.
		const x = lines[row].indexOf('Thinking');

		await ui.mockMouse.doubleClick(x, row);
		expect(ui.renderer.hasSelection).toBe(false);
		await ui.mockMouse.click(x, row);

		const open = await ui.waitForFrame((s) =>
			s.includes('Waiting for reasoning…'),
		);

		expect(open).toContain('▾ Thinking…');
		expect(ui.renderer.hasSelection).toBe(false);
	} finally {
		finish();
		await ui.dispose();
		chat.dispose();
	}
});
