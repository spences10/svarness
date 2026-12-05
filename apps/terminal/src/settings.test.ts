import { Conversation } from '@sth/core';
import { expect, test } from 'bun:test';
import { testRender } from 'opentui-svelte';
import App from './App.svelte';
import { Settings, type SettingsStore } from './settings.svelte';
import { themes } from './theme';

function memory(): SettingsStore & { data: Map<string, string> } {
	const data = new Map<string, string>();
	return {
		data,
		getSetting: (key) => data.get(key),
		setSetting(key, value) {
			if (value === undefined) data.delete(key);
			else data.set(key, value);
		},
	};
}

test('settings load saved values, ignore unknown choices and keep check per workspace', () => {
	const store = memory();
	store.data.set('theme', 'No such theme');
	store.data.set('edit_mode', 'ask');
	store.data.set('check:/a', 'bun test');
	const a = new Settings(store, '/a');
	expect(a.theme).toBe(themes[0].name);
	expect(a.edit_mode).toBe('ask');
	expect(a.check_argv).toEqual(['bun', 'test']);
	expect(new Settings(store, '/b').check_argv).toBeUndefined();
	a.set('check', '');
	expect(store.data.has('check:/a')).toBe(false);
	expect(() => a.set('check', 'bun "x')).toThrow('Unfinished');
	expect(a.check).toBe('');
});

test('F2 opens settings; arrows change choices and Enter edits text fields', async () => {
	const store = memory();
	const settings = new Settings(store, '/w');
	const chat = new Conversation({
		model: { async reply() {} },
		checker: async () => ({ command: '', exitCode: 0, output: '' }),
	});
	const ui = await testRender(App, {
		width: 84,
		height: 24,
		kittyKeyboard: true,
		props: { conversation: chat, mode: 'Fixture', settings },
	});
	const keys = ui.mockInput;
	try {
		keys.pressKey('F2');
		await ui.waitForFrame(
			(s) => s.includes('Settings') && s.includes('› Theme'),
		);
		keys.pressArrow('right');
		await ui.waitForFrame((s) => s.includes(themes[1].name));
		expect(store.data.get('theme')).toBe(themes[1].name);
		keys.pressArrow('down');
		keys.pressArrow('right');
		await ui.waitForFrame((s) => s.includes('Ask first'));
		expect(chat.mode).toBe('ask');
		keys.pressArrow('down');
		keys.pressEnter();
		await ui.waitForFrame((s) => s.includes('Enter save'));
		await keys.typeText('bun test');
		keys.pressEnter();
		await ui.waitForFrame((s) => s.includes('  bun test'));
		expect(store.data.get('check:/w')).toBe('bun test');
		keys.pressEscape();
		await ui.waitForFrame(
			(s) => !s.includes('Settings') && s.includes('check bun test'),
		);
	} finally {
		await ui.dispose();
		chat.dispose();
	}
});
