import type { ExtensionToggle } from '@svarness/domain/extension-api';
import { settings_rows } from '@svarness/app/settings/rows';
import { settings_sections } from '@svarness/app/settings/sections';
import {
	fields,
	Settings,
} from '@svarness/app/settings/settings.svelte';
import {
	database_view,
	row_hint,
} from '@svarness/app/settings/storage-fields';
import { gated_context } from '@svarness/app/settings/turn-settings';
import { Conversation } from '@svarness/core';
import type { ContextStore } from '@svarness/domain';
import { themes } from '@svarness/presentation';
import { database_location } from '@svarness/sqlite';
import { mkdtempDisposableSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, onTestFinished, test, vi } from 'vite-plus/test';
import { start_extensions } from '../extensions/index.ts';
import {
	settings_store as memory,
	render_settings,
} from '../test/settings.ts';

async function open_panel(
	settings = new Settings(),
	width = 70,
	height = 30,
) {
	const ui = await render_settings(settings, width, height);

	const keys = ui.mockInput;

	const wait = (text: string) =>
		ui.waitForFrame((s) => s.includes(text));

	keys.pressKey('F2');
	const first = await wait('› ▸ Model');

	return { ui, keys, wait, first };
}

const page_up = '\x1b[5~';
const page_down = '\x1b[6~';

async function open_subpanel(
	settings: Settings,
	name: 'Sandbox' | 'Connections',
	width = 70,
) {
	const panel = await open_panel(settings, width);
	const { first, keys, wait } = panel;
	expect(first).not.toContain('Sandbox providers');
	keys.pressKey(page_up);
	keys.pressKey(page_up);
	keys.pressEnter();
	await wait(`  ${name}`);
	keys.pressArrow('down');

	if (name === 'Connections') keys.pressArrow('down');
	await wait(`› ${name}`);
	keys.pressEnter();
	const frame = await wait(`Settings · ${name}`);

	return { ...panel, frame };
}

test('preferences survive changing workspace', () => {
	const store = memory();
	store.setSetting('theme', 'No such theme');
	const a = new Settings(store, '/a');
	expect(a.theme).toBe(themes[0].name);
	expect(a.activity_display).toBe('compact');
	expect(a.auto_name).toBe('on');
	a.set('activity_display', 'expanded');
	a.set('auto_name', 'off');
	const b = new Settings(store, '/b');
	expect(b.activity_display).toBe('expanded');
	expect(b.auto_name).toBe('off');
});

test.each([48, 120])(
	'F2 previews and saves the badge style at %i columns',
	async (width) => {
		const store = memory();

		const { keys, wait, ui } = await open_panel(
			new Settings(store),
			width,
		);

		await keys.typeText('badge');
		expect(await wait('› Status badges')).toContain('‹ Solid ›');
		keys.pressArrow('right');
		await wait('‹  Padded  ›');
		keys.pressArrow('right');
		await wait('‹  Soft  ›');
		keys.pressArrow('right');
		await wait('‹ ○ Quiet ›');
		keys.pressEscape();
		keys.pressEscape();
		await ui.waitForFrame((s) => !s.includes('Settings'));
		expect(new Settings(store).badge_style).toBe('quiet');
	},
);

test.each([48, 120])(
	'F2 saves independent Git status and diff styles at %i columns',
	async (width) => {
		const store = memory();

		const { keys, wait } = await open_panel(
			new Settings(store),
			width,
		);

		await keys.typeText('git');
		expect(await wait('› Git status')).toContain('‹ Accent ›');
		keys.pressArrow('right');
		await wait('‹ Muted ›');
		keys.pressArrow('down');
		expect(await wait('› Git diff')).toContain('‹ Off ›');
		keys.pressArrow('right');
		await wait('‹ Colour ›');
		const saved = new Settings(store);
		expect(saved.git_status).toBe('muted');
		expect(saved.git_diff).toBe('colour');
	},
);

test('compaction uses the saved token budget only while enabled', () => {
	const store = memory();
	const settings = new Settings(store);
	expect(settings.turn_options.compaction()).toEqual({
		enabled: true,
	});
	settings.set('compaction_keep', '40000');
	const saved = new Settings(store);
	expect(saved.turn_options.compaction()).toEqual({
		enabled: true,
		keep_recent_tokens: 40000,
	});
	saved.set('compaction', 'off');
	expect(saved.turn_options.compaction()).toEqual({ enabled: false });
});

test('requests use provider defaults until saved choices override them', () => {
	const store = memory();
	const settings = new Settings(store);
	expect(settings.requests()).toEqual({
		timeout_ms: undefined,
		max_retries: undefined,
		max_tokens: undefined,
		proxy: undefined,
	});
	settings.set('request_timeout', '120000');
	settings.set('request_retries', '0');
	settings.set('max_reply', '8192');
	settings.set('http_proxy', ' http://localhost:3128 ');
	expect(new Settings(store).requests()).toEqual({
		timeout_ms: 120000,
		max_retries: 0,
		max_tokens: 8192,
		proxy: 'http://localhost:3128',
	});
});

test('the HTTP proxy must be an http or https URL', () => {
	const settings = new Settings();
	expect(() => settings.set('http_proxy', 'localhost:3128')).toThrow(
		'http:// or https://',
	);
	expect(() => settings.set('http_proxy', 'socks5://h:1')).toThrow();
	settings.set('http_proxy', '');
	expect(settings.http_proxy).toBe('');
});

test('agent and queue delivery settings survive reopening', () => {
	const store = memory();
	const settings = new Settings(store);
	expect(settings.turn_options.queue_modes()).toEqual({
		steering: 'all',
		follow_up: 'one-at-a-time',
	});
	settings.set('steering_mode', 'one-at-a-time');
	settings.set('follow_up_mode', 'all');
	const saved = new Settings(store);
	expect(saved.turn_options.queue_modes()).toEqual({
		steering: 'one-at-a-time',
		follow_up: 'all',
	});
});

test('Hidden env vars starts empty and persists explicit globs', () => {
	const store = memory();
	const settings = new Settings(store);
	expect(settings.hidden_env).toEqual([]);
	settings.set('shell_env', '*_DSN, !*PASSWORD*, *TOKEN*');
	const saved = new Settings(store);
	expect(saved.hidden_env).toEqual(['*_DSN', '*TOKEN*']);
});

test('F2 saves choices and text fields', async () => {
	const store = memory();

	const { keys, wait, ui } = await open_panel(
		new Settings(store, '/w'),
		84,
		24,
	);

	keys.pressKey(page_up);
	await wait('› ▸ Appearance');
	keys.pressEnter();
	await wait('› ▾ Appearance');
	keys.pressArrow('down');
	await wait('› Theme');
	keys.pressArrow('right');
	await wait(themes[1].name);
	keys.pressKey(page_down);
	keys.pressKey(page_down);
	await wait('› ▸ Approvals');
	keys.pressEnter();
	await wait('› ▾ Approvals');
	keys.pressArrow('down');
	await wait('› Finished branch');
	keys.pressArrow('right');
	await wait('Keep the branch');
	await keys.typeText('hidden');
	await wait('› Hidden env vars');
	keys.pressEnter();
	await wait('Enter save');
	await keys.typeText('MY_KEY');
	keys.pressEnter();
	await wait('  MY_KEY');
	keys.pressEscape();
	keys.pressEscape();
	await ui.waitForFrame((s) => !s.includes('Settings'));
	const saved = new Settings(store, '/w');
	expect(saved.theme).toBe(themes[1].name);
	expect(saved.branch_prompt).toBe('off');
	expect(saved.shell_env).toBe('MY_KEY');
});

test.each([48, 120])(
	'F2 saves Reduce motion without replacing splash and spinner choices at %i columns',
	async (width) => {
		const store = memory();
		const settings = new Settings(store);
		settings.set('title_spinner', 'braille');
		const { keys, wait } = await open_panel(settings, width);
		await keys.typeText('motion');
		expect(await wait('› Reduce motion')).toContain('‹ Off ›');
		keys.pressEnter();
		await wait('‹ On ›');
		expect(new Settings(store).reduce_motion).toBe('on');
		keys.pressArrow('left');
		await wait('‹ Off ›');
		const saved = new Settings(store);
		expect(saved.reduce_motion).toBe('off');
		expect(saved.splash).toBe('on');
		expect(saved.title_spinner).toBe('braille');
	},
);

test('the context sidecar follows the setting on each turn', async () => {
	const store = memory();
	const settings = new Settings(store);

	const sidecar: ContextStore = {
		capture: () => ({ id: 'x', bytes: 0, lines: 0, chunks: 0 }),
		search: () => [],
		get: () => [],
	};

	const seen: (ContextStore | undefined)[] = [];

	const chat = new Conversation({
		model: {
			async reply({ context, on_event }) {
				seen.push(context);
				on_event({ type: 'text', delta: 'ok' });
			},
		},
		context: gated_context(settings, () => sidecar),
	});

	onTestFinished(() => chat.dispose());
	await chat.send('one');
	settings.set('context_sidecar', 'off');
	expect(new Settings(store).context_sidecar).toBe('off');
	await chat.send('two');
	settings.set('context_sidecar', 'on');
	await chat.send('three');
	expect(seen).toEqual([sidecar, undefined, sidecar]);
});

test('at 24 rows the settings title and the selected last row stay on screen', async () => {
	const settings = new Settings();
	settings.set('reduce_motion', 'on');
	const { keys, wait, first } = await open_panel(settings, 84, 24);

	expect(first).toContain('Settings');
	keys.pressKey(page_up);
	keys.pressEnter();
	await wait('› ▾ Appearance');
	keys.pressKey(page_down);
	await wait('› ▸ Model');
	keys.pressArrow('up');
	const last = await wait('› Spinner speed');
	expect(last).toContain('Settings');
	expect(last).toContain('Esc close');
	expect(last).not.toContain('▸ Model');
});

test('log retention and session limits persist independently', () => {
	const store = memory();
	const settings = new Settings(store);
	const field = (key: string) => fields.find((f) => f.key === key)!;
	expect(settings.retention_days).toBe('14');
	expect(settings.retention_events).toBe('100000');

	for (const key of ['session_days', 'undo_days'] as const) {
		expect(settings[key]).toBe('0');
		expect(settings.shown(field(key))).toBe('Forever');
	}

	settings.set('retention_days', '0');
	settings.set('retention_events', '1000000');
	settings.set('session_days', '90');
	settings.set('undo_days', '30');
	const saved = new Settings(store);
	expect(saved.shown(field('retention_days'))).toBe('No limit');
	expect(saved.shown(field('session_days'))).toBe('90 days');
	expect(saved.retention_days).toBe('0');
	expect(saved.retention_events).toBe('1000000');
	expect(saved.session_days).toBe('90');
	expect(saved.undo_days).toBe('30');
});

test('Database file saves to config.json, not the database, and shows the active source', () => {
	using config = mkdtempDisposableSync(
		join(tmpdir(), 'svarness-db-setting-'),
	);

	vi.stubEnv('XDG_CONFIG_HOME', config.path);
	onTestFinished(() => {
		vi.unstubAllEnvs();
	});
	const env = { XDG_CONFIG_HOME: config.path };
	const store = memory();
	const settings = new Settings(store);
	const row = fields.find((f) => f.key === 'database_path')!;
	settings.use_database(
		database_view({ path: '/state/state.db', source: 'default' }),
	);
	expect(settings.shown(row)).toBe('default');
	expect(row_hint(row, settings.database)).toContain(
		'In use: /state/state.db, from the default.',
	);
	settings.set('database_path', '/data/svarness.db');
	expect(settings.shown(row)).toBe('/data/svarness.db');
	expect(store.getSetting('database_path')).toBeUndefined();
	expect(database_location(env)).toEqual({
		path: '/data/svarness.db',
		source: 'saved',
	});
	expect(() => settings.set('database_path', 'relative.db')).toThrow(
		'absolute path',
	);
	settings.set('database_path', '');
	expect(database_location(env).source).toBe('default');
	settings.use_database(
		database_view({ path: '/tmp/x.db', source: 'environment' }),
	);
	expect(row_hint(row, settings.database)).toContain(
		'In use: /tmp/x.db, from the SVARNESS_DB_PATH environment variable.',
	);
});

test.each([66, 100])(
	'F2 opens the Sandbox panel and returns to its row at %i columns',
	async (width) => {
		const settings = new Settings();

		const { keys, ui, wait, frame } = await open_subpanel(
			settings,
			'Sandbox',
			width,
		);

		expect(frame).toContain('› Sandbox providers');
		expect(frame).toContain('Esc back to settings');
		expect(frame).not.toContain('Theme');

		for (let i = 0; i < 7; i++) keys.pressArrow('down');
		await wait('› Sandbox probe');
		keys.pressArrow('right');
		await wait('Daily');
		expect(settings.sandbox_probe).toBe('daily');
		keys.pressEscape();
		await ui.waitForFrame(
			(s) =>
				s.includes('› Sandbox') && !s.includes('Settings · Sandbox'),
		);
		keys.pressEscape();
		await ui.waitForFrame((s) => !s.includes('Settings'));
	},
);

test('the Sandbox panel shows each image result and changing a choice requests a probe', async () => {
	const settings = new Settings();
	const soon = vi.fn();
	const result = { at: 1, key_id: '', error: null, note: null };
	settings.set(
		'sandbox_images',
		'docker-cloud=node:22, docker-cloud=bare',
	);
	settings.sandbox = {
		probes: {
			running: false,
			soon,
			results: {
				'docker-cloud': {
					'node:22': {
						...result,
						contents: 'Debian. Tools: git, tar.',
						missing: [],
					},
					bare: { ...result, contents: 'Alpine.', missing: ['git'] },
				},
			},
		},
	};

	const { keys, wait, frame } = await open_subpanel(
		settings,
		'Sandbox',
	);

	expect(frame).toContain(
		'docker-cloud node:22 · passed · Debian. Tools: git, tar.',
	);
	expect(frame).toContain('docker-cloud bare · not used · no git');

	for (let i = 0; i < 3; i++) keys.pressArrow('down');
	keys.pressArrow('right');
	await wait('› Sandbox network');
	expect(soon).toHaveBeenCalledTimes(1);
});

test('a live settings group shows updates and toggle failures, and cleans up', async () => {
	const settings = new Settings();

	const toggle = vi.fn(async () => {
		throw new Error('Could not save');
	});

	let update!: (rows: readonly ExtensionToggle[]) => void;
	const stop = vi.fn();

	const slot = start_extensions(
		{
			cwd: '',
			auth_path: '',
			extensions: settings.extensions,
		},
		[],
	).user;

	onTestFinished(() => slot.found.dispose());
	await slot.found.register(
		(api) =>
			api.register_settings_group({
				key: 'services',
				label: 'Connections',
				hint: 'Manage services',
				empty: 'Nothing connected',
				subscribe(publish) {
					update = publish;

					return stop;
				},
			}),
		'example',
	);

	const { keys, ui, frame, wait } = await open_subpanel(
		settings,
		'Connections',
	);

	expect(frame).toContain('Nothing connected');
	update([
		{
			key: 'stable-id',
			label: 'Docs',
			value: 'Ready',
			hint: 'Toggle docs',
			toggle,
		},
	]);
	await wait('‹ Ready ›');
	keys.pressArrow('right');
	await wait('Could not save');
	expect(toggle).toHaveBeenCalledOnce();
	keys.pressEscape();
	await ui.waitForFrame(
		(s) =>
			s.includes('› Connections') &&
			!s.includes('Settings · Connections'),
	);
	slot.found.dispose();
	expect(stop).toHaveBeenCalledOnce();
	expect(settings.extensions.groups.size).toBe(0);
});

test('search includes folded and sandbox fields; Esc clears the filter before closing', async () => {
	const settings = new Settings();
	const { keys, wait, ui } = await open_panel(settings);
	await keys.typeText('network');
	const frame = await wait('› Sandbox network');
	expect(frame).not.toContain('Theme');
	keys.pressArrow('right');
	await wait('None');
	expect(settings.sandbox_network).toBe('none');
	keys.pressEscape();
	await wait('› ▸ Model');
	await keys.typeText('theme');
	expect(await wait('› Theme')).not.toContain('▸ Appearance');
	await keys.typeText('zzz');
	await wait('No matches');
	keys.pressEscape();
	keys.pressEscape();
	await ui.waitForFrame((s) => !s.includes('Settings'));
});

test('each section starts folded and opens to just its own rows', () => {
	const settings = new Settings();
	settings.catalog = {
		provider_name: (id) => id,
		model: () => ({ thinking: ['off', 'low'] }),
	};
	const rows = () => settings_rows(settings, undefined, '');
	expect(rows()).toMatchObject(
		settings_sections.map((s) => ({
			label: `▸ ${s.title}`,
			count: s.keys.length,
		})),
	);
	const keys = settings_sections.flatMap((s) => [...s.keys]);
	expect(new Set(keys).size).toBe(keys.length);

	for (const section of settings_sections) {
		settings.folds.set(section.id, false);
		expect(
			rows()
				.filter((r) => r.kind !== 'heading')
				.map((r) => r.key),
		).toEqual(section.keys);
	}
});

test('opening a section closes the previous one and F2 remembers the open section', async () => {
	const { keys, ui, wait } = await open_panel();
	keys.pressKey(page_down);
	await wait('› ▸ Approvals');
	keys.pressKey(page_down);
	expect(await wait('› ▸ Turns and agents')).not.toContain(
		'Agents at once',
	);
	keys.pressEnter();
	const open = await wait('Name sessions');
	expect(open).toContain('› ▾ Turns and agents');
	expect(open).toContain('Agents at once');
	keys.pressArrow('left');
	await ui.waitForFrame(
		(s) =>
			s.includes('› ▸ Turns and agents') &&
			!s.includes('Agents at once'),
	);
	keys.pressArrow('right');
	await wait('› ▾ Turns and agents');
	keys.pressKey(page_up);
	await wait('› ▸ Approvals');
	keys.pressEnter();
	await ui.waitForFrame(
		(s) =>
			s.includes('› ▾ Approvals') &&
			s.includes('▸ Turns and agents') &&
			!s.includes('Agents at once'),
	);
	keys.pressEscape();
	await ui.waitForFrame((s) => !s.includes('Settings'));
	keys.pressKey('F2');
	await wait('▾ Approvals');
});
