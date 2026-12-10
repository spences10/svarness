import { themes, type Theme } from '@svarness/view';
import { testRender } from 'opentui-svelte';
import { RGBA } from 'opentui-svelte/core';
import { expect, test } from 'vite-plus/test';
import Review from './review.svelte';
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

test('review differentiates removal, addition and approval actions with the selected palette', async () => {
	const theme = themes[1];

	const ui = await testRender(Review, {
		width: 70,
		height: 16,
		props: {
			theme,
			review: {
				change: {
					path: 'note',
					before: 'old\n',
					after: 'new\n',
					status: 'pending',
				},
				asked_at: 0,
				approve() {},
				approve_all() {},
				decline() {},
			},
		},
	});

	try {
		await ui.waitForFrame((s) => s.includes('+ new'));

		const spans = ui
			.captureSpans()
			.lines.flatMap((line) => line.spans);

		for (const [text, color] of [
			['- old', theme.danger],
			['+ new', theme.success],
			['[E Edit]', theme.accent],
			['[Enter Apply]', theme.success],
			['[Esc Decline]', theme.danger],
		]) {
			expect(
				spans.find((span) => span.text.includes(text))?.fg.toInts(),
			).toEqual(RGBA.fromHex(color).toInts());
		}

		ui.mockInput.pressKey('e');
		await ui.waitForFrame((s) => s.includes('Edit contents'));

		const input = ui
			.captureSpans()
			.lines.flatMap((line) => line.spans)
			.find((span) => span.text.includes('new'));

		expect(input?.fg.toInts()).toEqual(
			RGBA.fromHex(theme.text).toInts(),
		);
		expect(input?.bg.toInts()).toEqual(
			RGBA.fromHex(theme.surface).toInts(),
		);
	} finally {
		await ui.dispose();
	}
});
