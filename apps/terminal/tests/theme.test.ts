import { expect, test } from 'bun:test';
import { testRender } from 'opentui-svelte';
import { RGBA } from 'opentui-svelte/core';
import Review from '../src/Review.svelte';
import ThemeSelector from '../src/ThemeSelector.svelte';
import { markdown_styles, themes, type Theme } from '../src/theme';

function luminance(hex: string) {
	const [r, g, b] = RGBA.fromHex(hex)
		.toInts()
		.map((byte) => {
			const channel = byte / 255;
			return channel <= 0.04045
				? channel / 12.92
				: ((channel + 0.055) / 1.055) ** 2.4;
		});
	return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

for (const theme of themes) {
	test(`${theme.name} gives text 4.5:1 and borders 3:1 contrast on both surfaces`, () => {
		for (const surface of [theme.background, theme.surface]) {
			for (const key of [
				'text',
				'muted',
				'accent',
				'user',
				'warning',
				'success',
				'danger',
				'border',
			] as const) {
				const a = luminance(theme[key]),
					b = luminance(surface);
				expect(
					(Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05),
				).toBeGreaterThanOrEqual(key === 'border' ? 3 : 4.5);
			}
		}
	});
}

test('Neon Afterglow keeps the original heading, link and code colours independent', () => {
	const theme = themes.find(
		(theme) => theme.name === 'Neon Afterglow',
	);
	expect(theme).toBeDefined();
	const styles = markdown_styles(theme!);
	expect(styles['markup.heading.1']).toEqual({
		fg: '#ff00cc',
		bold: true,
	});
	expect(styles['markup.link.label']).toEqual({
		fg: '#00eaff',
		underline: true,
	});
	expect(styles['markup.raw'].fg).toBe('#ccff00');
});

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
			proposal: {
				path: 'note',
				before: 'old\n',
				after: 'new\n',
				summary: 'Review colors',
			},
			harness: { async approve() {}, decline() {} },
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
			['[F2 Edit]', theme.accent],
			['[F3 Accept]', theme.success],
			['[F4 Decline]', theme.danger],
		]) {
			expect(
				spans.find((span) => span.text.includes(text))?.fg.toInts(),
			).toEqual(RGBA.fromHex(color).toInts());
		}
		ui.mockInput.pressKey('F2');
		await ui.waitForFrame((s) => s.includes('Full replacement'));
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
