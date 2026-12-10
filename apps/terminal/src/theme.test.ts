import { themes, type Theme } from '@svarness/view';
import { testRender } from 'opentui-svelte';
import { expect, test } from 'vite-plus/test';
import ThemeSelector from './theme-selector.svelte';

test('chooser starts at active theme; arrows browse, Enter applies, Escape cancels, click chooses a row', async () => {
	const choices: Theme[] = [];
	let closes = 0;

	const ui = await testRender(ThemeSelector, {
		width: 56,
		height: 12,
		kittyKeyboard: true,
		props: {
			theme: themes[1],
			onchoose: (choice: Theme) => choices.push(choice),
			onclose: () => {
				closes++;
			},
		},
	});

	try {
		await ui.waitForFrame((s) => s.includes(`▶ ${themes[1].name}`));
		ui.mockInput.pressArrow('down');
		await ui.waitForFrame((s) => s.includes(`▶ ${themes[2].name}`));
		expect(choices).toEqual([]);
		ui.mockInput.pressEscape();
		await ui.waitFor(() => closes === 1);
		expect(choices).toEqual([]);

		ui.mockInput.pressArrow('up');
		ui.mockInput.pressEnter();
		await ui.waitFor(() => choices.length === 1);
		expect(choices[0]).toEqual(themes[1]);
		const rows = ui.captureCharFrame().split('\n');

		const row = rows.findIndex((line) =>
			line.includes(themes[0].name),
		);

		await ui.mockMouse.click(rows[row].indexOf(themes[0].name), row);
		expect(choices[1]).toEqual(themes[0]);
	} finally {
		await ui.dispose();
	}
});
