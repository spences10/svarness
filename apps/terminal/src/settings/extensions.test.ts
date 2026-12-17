import { settings_rows } from '@svarness/app/settings/rows';
import { Settings } from '@svarness/app/settings/settings.svelte';
import { expect, onTestFinished, test } from 'vite-plus/test';
import { UserSlot } from '../extensions/user/index.ts';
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

test('provider controls are hidden without a registered provider', () => {
	const settings = new Settings();
	settings.agents = () => false;
	settings.sandbox = () => undefined;

	for (const label of [
		'sandbox network',
		'agents at once',
		'finished branch',
	])
		expect(settings_rows(settings, undefined, label)).toEqual([]);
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

test('input defaults must be valid and a rejected saved value stays on disk', () => {
	const store = settings_store();
	const { extensions } = new Settings(store);
	extensions.add(file, 'Notes', file);
	const fields = extensions.choices(file);

	const count = {
		kind: 'number',
		key: 'count',
		label: 'Copies',
		hint: 'Number of copies.',
		default: 1,
		validate: (n: number) =>
			n > 0 ? undefined : 'Choose at least one.',
	} as const;

	expect(() => fields.register({ ...count, default: 0 })).toThrow(
		'Choose at least one.',
	);
	fields.register(count);
	fields.publish();
	const key = extensions.rows[1].key;
	store.setSetting(key, '0');
	const next = new Settings(store).extensions.choices(file);
	expect(next.register(count)()).toBe(1);
	expect(store.getSetting(key)).toBe('0');
});

async function open_extensions(settings: Settings, width: number) {
	const ui = await render_settings(settings, width, 30);
	const keys = ui.mockInput;

	const frame = (text: string) =>
		ui.waitForFrame((s) => s.includes(text));

	keys.pressKey('F2');
	await frame('› ▸ Model');
	keys.pressKey('\x1b[5~');
	await frame('› ▸ Extensions');
	keys.pressEnter();

	return { keys, frame };
}

test.each([48, 120])(
	'F2 toggles extensions and edits their live choices at %i columns',
	async (width) => {
		const store = settings_store();
		const settings = new Settings(store);
		const read = notes(settings);
		const { keys, frame } = await open_extensions(settings, width);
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

async function jobs({ extensions }: Settings, id = file) {
	extensions.add(id, 'Jobs', id);

	const { found } = new UserSlot({
		auth_path: '',
		cwd: '',
		extensions,
	});

	onTestFinished(() => found.dispose());
	let images!: () => string;
	let limit!: () => number;

	await found.register((api) => {
		images = api.register_setting({
			kind: 'text',
			key: 'theme',
			label: 'Job images',
			hint: 'Provider and image.',
			placeholder: 'none',
			default: '',
			validate: (value) =>
				value && !value.includes('=')
					? 'Use provider=image.'
					: undefined,
		});
		limit = api.register_setting({
			kind: 'number',
			key: 'limit',
			label: 'Job limit',
			hint: 'How many jobs can run at once.',
			default: 2,
			validate: (n) =>
				Number.isSafeInteger(n) && n > 0
					? undefined
					: 'Use a positive integer.',
		});
	}, id);

	return () => [images(), limit()];
}

test.each([48, 120])(
	'F2 edits and validates extension inputs at %i columns',
	async (width) => {
		const store = settings_store();
		const settings = new Settings(store);
		const read = await jobs(settings);
		const { keys, frame } = await open_extensions(settings, width);
		expect(await frame('Job limit')).toContain('Job images');
		await keys.typeText('job');
		await frame('› Jobs');
		keys.pressArrow('down');
		expect(await frame('Enter edit')).toContain('none');
		keys.pressEnter();
		await frame('Enter save');
		await keys.typeText('dev');
		keys.pressEnter();
		expect(await frame('Use provider=image.')).toContain(
			'Enter save',
		);
		expect(read()).toEqual(['', 2]);
		await keys.typeText('=base');
		keys.pressEnter();
		expect(await frame('Enter edit')).toContain('dev=base');
		expect(read()).toEqual(['dev=base', 2]);
		keys.pressArrow('down');
		await frame('›   Job limit');
		keys.pressEnter();
		await frame('Enter save');
		keys.pressBackspace();
		await keys.typeText('x');
		keys.pressEnter();
		await frame('Enter a finite number.');
		keys.pressBackspace();
		await keys.typeText('0');
		keys.pressEnter();
		await frame('Use a positive integer.');
		expect(read()).toEqual(['dev=base', 2]);
		keys.pressBackspace();
		await keys.typeText('3');
		keys.pressEnter();
		await frame('Enter edit');
		expect(read()).toEqual(['dev=base', 3]);
		keys.pressEnter();
		await frame('Enter save');
		await keys.typeText('4');
		keys.pressEscape();
		await frame('Enter edit');
		expect(read()).toEqual(['dev=base', 3]);
		const restored = new Settings(store);
		expect((await jobs(restored))()).toEqual(['dev=base', 3]);
		expect((await jobs(restored, other))()).toEqual(['', 2]);
		expect(store.getSetting('theme')).toBeUndefined();
	},
);
