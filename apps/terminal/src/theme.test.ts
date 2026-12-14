import { Settings } from '@svarness/app/settings/settings.svelte';
import { Conversation } from '@svarness/core';
import { themes } from '@svarness/presentation';
import { testRender } from 'opentui-svelte';
import { expect, test } from 'vite-plus/test';
import App from './app.svelte';

async function render_chooser(
	saved: string,
	width = 70,
	height = 30,
) {
	const writes: (string | undefined)[] = [];

	const settings = new Settings({
		getSetting: (key) => (key === 'theme' ? saved : undefined),
		setSetting: (key, value) => {
			if (key === 'theme') writes.push(value);
		},
	});

	const chat = new Conversation({ model: { async reply() {} } });

	const ui = await testRender(App, {
		width,
		height,
		kittyKeyboard: true,
		props: { conversation: chat, mode: 'Fixture', settings },
	});

	return {
		settings,
		writes,
		keys: ui.mockInput,
		mouse: ui.mockMouse,
		selected: (name: string) =>
			ui.waitForFrame((s) => s.includes(`▶ ${name}`)),
		closed: () => ui.waitForFrame((s) => !s.includes('▶')),
		async [Symbol.asyncDispose]() {
			await ui.dispose();
			chat.dispose();
		},
	};
}

test('F6 previews without saving; Escape restores the personal theme and Enter keeps the preview', async () => {
	const personal = { ...themes[0], name: 'Desk', accent: '#77bbcc' };
	await using ui = await render_chooser(personal.name);
	ui.settings.add_themes([personal]);

	ui.keys.pressKey('F6');
	await ui.selected(personal.name);
	ui.keys.pressArrow('down');
	ui.keys.pressArrow('down');
	await ui.selected(themes[1].name);
	expect(ui.settings.active_theme).toBe(themes[1]);
	ui.keys.pressEscape();
	await ui.closed();
	expect(ui.settings.active_theme).toBe(personal);
	expect(ui.writes).toEqual([]);

	ui.keys.pressKey('F6');
	await ui.selected(personal.name);
	ui.keys.pressArrow('up');
	ui.keys.pressArrow('up');
	await ui.selected(themes[2].name);
	ui.keys.pressEnter();
	await ui.closed();
	expect(ui.settings.active_theme).toBe(themes[2]);
	expect(ui.writes).toEqual([themes[2].name]);
});

test('Escape preserves an unavailable saved theme until its extension returns', async () => {
	await using ui = await render_chooser('Desk', 120);
	ui.keys.pressKey('F6');
	await ui.selected(themes[0].name);
	ui.keys.pressArrow('down');
	await ui.selected(themes[1].name);
	ui.keys.pressEscape();
	await ui.closed();
	expect(ui.settings.active_theme).toBe(themes[0]);
	expect(ui.writes).toEqual([]);
	ui.settings.add_themes([{ ...themes[0], name: 'Desk' }]);
	expect(ui.settings.theme).toBe('Desk');
});

test('j/k move one row, Shift+arrows jump five and wrap, and clicking a scrolled row saves it', async () => {
	await using ui = await render_chooser(themes[0].name, 56, 12);
	ui.settings.add_themes(
		Array.from({ length: 6 }, (_, i) => ({
			...themes[0],
			name: `Desk ${i}`,
		})),
	);

	const palettes = ui.settings.palettes;
	ui.keys.pressKey('F6');
	await ui.selected(palettes[0].name);
	ui.keys.pressKey('j');
	await ui.selected(palettes[1].name);
	ui.keys.pressArrow('down', { shift: true });
	await ui.selected(palettes[6].name);
	ui.keys.pressArrow('up', { shift: true });
	await ui.selected(palettes[1].name);
	ui.keys.pressKey('k');
	await ui.selected(palettes[0].name);
	ui.keys.pressArrow('up', { shift: true });
	await ui.selected(palettes.at(-1)!.name);
	ui.keys.pressArrow('down', { shift: true });
	await ui.selected(palettes[0].name);
	ui.keys.pressKey('k');
	const rows = (await ui.selected(palettes.at(-1)!.name)).split('\n');
	const name = palettes.at(-2)!.name;
	const row = rows.findIndex((line) => line.includes(name));
	await ui.mouse.click(rows[row].indexOf(name), row);
	await ui.closed();
	expect(ui.settings.theme).toBe(name);
	expect(ui.writes).toEqual([name]);
});
