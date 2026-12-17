import { settings_rows } from '@svarness/app/settings/rows';
import { Settings } from '@svarness/app/settings/settings.svelte';
import { expect, test } from 'vite-plus/test';
import { render_settings, settings_store } from '../test/settings.ts';

const file = '/a/notes.ts';
const other = '/b/notes.ts';

const mode = {
	key: 'theme',
	label: 'Note mode',
	hint: 'How to show notes.',
	options: [
		{ value: 'f', label: 'Full' },
		{ value: 's', label: 'Short' },
	],
	default: 's',
} as const;

function notes(settings: Settings, id = file) {
	settings.extensions.add(id, 'Notes', id);
	const choices = settings.extensions.choices(id);
	const read = choices.register(mode);
	choices.publish();

	return read;
}

test('switches are registered once, read before startup and kept fixed until reload', () => {
	const store = settings_store();
	const { extensions } = new Settings(store);
	expect(extensions.add(file, 'Notes', file)).toBe(true);
	extensions.toggle(file);
	expect(extensions.add(file, 'Duplicate', 'ignored')).toBe(true);
	expect(extensions.list).toEqual([
		{
			id: file,
			label: 'Notes',
			hint: file,
			active: true,
			enabled: false,
			live_tools: false,
		},
	]);
	const next = new Settings(store).extensions;
	expect(next.active(file)).toBe(false);
	expect(next.active(other)).toBe(true);
	expect(next.add(file, 'Notes', file)).toBe(false);
	next.toggle(file);
	expect(next.active(file)).toBe(false);
	expect(new Settings(store).extensions.active(file)).toBe(true);
});

test('the model question switch moves out of Approvals and follows ask_user on every turn', () => {
	const store = settings_store();
	store.setSetting('ask_user', 'off');
	const settings = new Settings(store);
	const { extensions } = settings;
	expect(settings_rows(settings, undefined, 'questions')).toEqual([]);
	expect(
		extensions.add(
			'ask-user',
			'Questions from the model',
			'Ask',
			true,
		),
	).toBe(false);
	const found = settings_rows(settings, undefined, 'questions');
	expect(found.map((r) => r.kind)).toEqual(['extension']);
	extensions.toggle('ask-user');
	expect(extensions.list[0]).toMatchObject({
		active: true,
		enabled: true,
	});
	expect(new Settings(store).ask_user).toBe('on');
	settings.set('ask_user', 'off');
	expect(extensions.active('ask-user')).toBe(false);
});

test('inactive extensions hide their controls, not their switches', () => {
	const store = settings_store();
	const settings = new Settings(store);
	const saved = new Settings(store);

	for (const id of ['mcp', 'sandbox', 'agents']) {
		settings.extensions.add(id, id, id);
		settings.extensions.toggle(id);
		saved.extensions.add(id, id, id);
	}

	expect(
		settings_rows(settings, undefined, 'sandbox network'),
	).toHaveLength(1);
	expect(
		settings_rows(saved, undefined, 'sandbox').map((r) => r.kind),
	).toEqual(['extension']);
	expect(
		settings_rows(saved, undefined, 'mcp').map((r) => r.kind),
	).toEqual(['extension']);
	expect(settings_rows(saved, undefined, 'agents at once')).toEqual(
		[],
	);
	expect(settings_rows(saved, undefined, 'finished branch')).toEqual(
		[],
	);
	expect(
		settings_rows(saved, undefined, '').map((r) => r.label),
	).not.toContain('▸ Sandboxes and servers');
});

test('an unpublished or invalid setting never reaches F2', () => {
	const settings = new Settings();
	settings.extensions.add(file, 'Notes', file);
	const choices = settings.extensions.choices(file);
	expect(() =>
		choices.register({ ...mode, default: 'absent' }),
	).toThrow(/default/);
	expect(() =>
		choices.register({
			...mode,
			options: [...mode.options, ...mode.options],
		}),
	).toThrow(/Duplicate option/);
	expect(choices.register(mode)()).toBe('s');
	expect(() => choices.register(mode)).toThrow(/Duplicate setting/);
	expect(settings_rows(settings, undefined, 'note mode')).toEqual([]);
});

test.each([48, 120])(
	'F2 toggles extensions and edits their live choices at %i columns',
	async (width) => {
		const store = settings_store();
		const settings = new Settings(store);
		const read = notes(settings);
		const ui = await render_settings(settings, width, 30);
		const keys = ui.mockInput;

		const frame = (text: string) =>
			ui.waitForFrame((s) => s.includes(text));

		keys.pressKey('F2');
		await frame('› ▸ Model');
		keys.pressKey('\x1b[5~');
		await frame('› ▸ Extensions');
		keys.pressEnter();
		expect(await frame('Note mode')).toContain('▾ Extensions');
		keys.pressArrow('down');
		expect(await frame('› Notes')).toContain('‹ On ›');
		keys.pressEnter();
		expect(await frame('‹ Off* ›')).toContain(
			'Pending: Off after /reload',
		);
		keys.pressArrow('left');
		expect(await frame('‹ On ›')).not.toContain('Pending:');
		expect(new Settings(store).extensions.active(file)).toBe(true);
		await keys.typeText('note mode');
		expect(await frame('‹ Short ›')).not.toContain('▾ Extensions');
		keys.pressArrow('right');
		await frame('‹ Full ›');
		expect(read()).toBe('f');
		const saved = new Settings(store);
		expect(notes(saved)()).toBe('f');
		expect(notes(saved, other)()).toBe('s');
		expect(store.getSetting('theme')).toBeUndefined();
	},
);
