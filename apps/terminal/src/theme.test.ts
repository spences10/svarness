import { Settings } from '@svarness/app/settings/settings.svelte';
import { Conversation } from '@svarness/core';
import { themes, type Theme } from '@svarness/view';
import { testRender } from 'opentui-svelte';
import { expect, test } from 'vite-plus/test';
import App from './app.svelte';
import ThemeSelector from './theme-selector.svelte';

test('chooser starts at active theme; arrows show each theme, Enter keeps it, Escape goes back to the first, click chooses a row', async () => {
	const choices: Theme[] = [];
	let closes = 0;

	const ui = await testRender(ThemeSelector, {
		width: 56,
		height: 12,
		kittyKeyboard: true,
		props: {
			theme: themes[1],
			onpick: (choice: Theme) => choices.push(choice),
			onclose: () => {
				closes++;
			},
		},
	});

	try {
		await ui.waitForFrame((s) => s.includes(`▶ ${themes[1].name}`));
		ui.mockInput.pressArrow('down');
		await ui.waitForFrame((s) => s.includes(`▶ ${themes[2].name}`));
		// Browsing to a theme shows it at once.
		expect(choices).toEqual([themes[2]]);
		ui.mockInput.pressArrow('up');
		await ui.waitForFrame((s) => s.includes(`▶ ${themes[1].name}`));
		expect(choices).toEqual([themes[2], themes[1]]);
		// Enter keeps the one shown: nothing more to pick.
		ui.mockInput.pressEnter();
		await ui.waitFor(() => closes === 1);
		expect(choices).toHaveLength(2);
		// The chooser's theme is the one it opened with here, so Escape
		// has nothing to go back to.
		ui.mockInput.pressEscape();
		await ui.waitFor(() => closes === 2);
		expect(choices).toHaveLength(2);

		const rows = ui.captureCharFrame().split('\n');

		const row = rows.findIndex((line) =>
			line.includes(themes[0].name),
		);

		await ui.mockMouse.click(rows[row].indexOf(themes[0].name), row);
		expect(choices[2]).toEqual(themes[0]);
		expect(closes).toBe(3);
	} finally {
		await ui.dispose();
	}
});

test('F6 shows each theme as it is browsed to, Escape puts the first one back and Enter keeps the one shown', async () => {
	const settings = new Settings();

	const chat = new Conversation({
		model: { async reply() {} },
		checker: async () => ({ command: '', exitCode: 0, output: '' }),
	});

	const ui = await testRender(App, {
		width: 70,
		height: 30,
		kittyKeyboard: true,
		props: { conversation: chat, mode: 'Fixture', settings },
	});

	const keys = ui.mockInput;

	try {
		keys.pressKey('F6');
		await ui.waitForFrame((s) => s.includes(`▶ ${themes[0].name}`));
		keys.pressArrow('down');
		await ui.waitFor(() => settings.theme === themes[1].name);
		await ui.waitForFrame((s) => s.includes(`▶ ${themes[1].name}`));
		keys.pressEscape();
		await ui.waitForFrame((s) => !s.includes('▶'));
		expect(settings.theme).toBe(themes[0].name);

		keys.pressKey('F6');
		await ui.waitForFrame((s) => s.includes(`▶ ${themes[0].name}`));
		keys.pressArrow('down');
		keys.pressArrow('down');
		await ui.waitFor(() => settings.theme === themes[2].name);
		keys.pressEnter();
		await ui.waitForFrame((s) => !s.includes('▶'));
		expect(settings.theme).toBe(themes[2].name);
	} finally {
		await ui.dispose();
		chat.dispose();
	}
});
