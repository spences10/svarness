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
import { Conversation, type ContextStore } from '@svarness/core';
import type { SettingsStore } from '@svarness/settings';
import { database_location } from '@svarness/sqlite';
import { themes } from '@svarness/view';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { testRender } from 'opentui-svelte';
import { expect, test } from 'vite-plus/test';
import App from '../app.svelte';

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

// A fold brings its rows in over a few timer ticks, which the render
// passes of waitForFrame do not wait for: this waits in real time.
async function after_fold(
	ui: Awaited<ReturnType<typeof testRender>>,
	done: (frame: string) => boolean,
) {
	for (let tries = 0; tries < 100; tries++) {
		await ui.renderOnce();

		const frame = ui.captureCharFrame();

		if (done(frame)) return frame;
		await new Promise((resolve) => setTimeout(resolve, 10));
	}

	throw new Error('The fold did not finish.');
}

// The MCP servers row, the last of its section; the section's hint names
// the servers too, after one space.
const mcp_row_shown = (frame: string) =>
	frame.includes('  MCP servers');

test('settings load saved values, ignore unknown choices and keep check per workspace', () => {
	const store = memory();
	store.data.set('theme', 'No such theme');
	store.data.set('branch_prompt', 'off');
	store.data.set('check:/a', 'pnpm test');
	const a = new Settings(store, '/a');
	expect(a.theme).toBe(themes[0].name);
	expect(a.branch_prompt).toBe('off');
	expect(a.check_argv).toEqual(['pnpm', 'test']);
	expect(new Settings(store, '/b').check_argv).toBeUndefined();
	a.set('check', '');
	expect(store.data.has('check:/a')).toBe(false);
	expect(() => a.set('check', 'pnpm "x')).toThrow('Unfinished');
	expect(a.check).toBe('');
});

test('Activity defaults to Compact and saves Expanded across workspaces', () => {
	const store = memory();
	const settings = new Settings(store, '/a');
	expect(settings.activity_display).toBe('compact');
	settings.set('activity_display', 'expanded');
	expect(new Settings(store, '/b').activity_display).toBe('expanded');
});

test('Keep when compacting round-trips and reaches the compaction settings', () => {
	const store = memory();
	const settings = new Settings(store, '/a');
	expect(settings.turn_options.compaction()).toEqual({
		enabled: true,
	});
	settings.set('compaction', '32768');
	settings.set('compaction_keep', '40000');
	expect(store.data.get('compaction_keep')).toBe('40000');
	const saved = new Settings(store, '/a');
	expect(saved.turn_options.compaction()).toEqual({
		enabled: true,
		reserve_tokens: 32768,
		keep_recent_tokens: 40000,
	});
	saved.set('compaction', 'off');
	expect(saved.turn_options.compaction()).toEqual({
		enabled: false,
		keep_recent_tokens: 40000,
	});
});

test('request settings default to the provider defaults and follow the saved choices', () => {
	const store = memory();
	const settings = new Settings(store, '/a');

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

	expect(new Settings(store, '/a').requests()).toEqual({
		timeout_ms: 120000,
		max_retries: 0,
		max_tokens: 8192,
		proxy: 'http://localhost:3128',
	});
});

test('the HTTP proxy must be an http or https URL', () => {
	const settings = new Settings(memory(), '/a');

	expect(() => settings.set('http_proxy', 'localhost:3128')).toThrow(
		'http:// or https://',
	);
	expect(() => settings.set('http_proxy', 'socks5://h:1')).toThrow();
	settings.set('http_proxy', '');
	expect(settings.http_proxy).toBe('');
});

test('Enter during a reply defaults to Steer, queue delivery to Pi-style follow-ups and joined steering, and they round-trip', () => {
	const store = memory();
	const settings = new Settings(store, '/a');
	expect(settings.enter_reply).toBe('steer');
	settings.set('enter_reply', 'queue');
	expect(new Settings(store, '/a').enter_reply).toBe('queue');
	expect(settings.turn_options.queue_modes()).toEqual({
		steering: 'all',
		follow_up: 'one-at-a-time',
	});
	settings.set('steering_mode', 'one-at-a-time');
	settings.set('follow_up_mode', 'all');

	expect(
		new Settings(store, '/a').turn_options.queue_modes(),
	).toEqual({
		steering: 'one-at-a-time',
		follow_up: 'all',
	});
});

test('Hidden env vars adds to the default list, and !entry removes a default', () => {
	const store = memory();
	const settings = new Settings(store, '/a');

	expect(settings.hidden_env).toContain('*TOKEN*');

	settings.set('shell_env', '*_DSN, !*TOKEN*');
	expect(settings.hidden_env).toContain('*_DSN');
	expect(settings.hidden_env).not.toContain('*TOKEN*');
	expect(new Settings(store, '/a').hidden_env).toContain('*_DSN');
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
			(s) => s.includes('Settings') && s.includes('› ▸ Model'),
		);
		// PageUp from the first heading wraps to the last section.
		keys.pressKey('\x1b[5~');
		await ui.waitForFrame((s) => s.includes('› ▸ Appearance'));
		// Sections open folded; Enter unfolds the one selected.
		keys.pressEnter();
		await ui.waitForFrame((s) => s.includes('› ▾ Appearance'));
		keys.pressArrow('down');
		await ui.waitForFrame((s) => s.includes('› Theme'));
		keys.pressArrow('right');
		await ui.waitForFrame((s) => s.includes(themes[1].name));
		expect(store.data.get('theme')).toBe(themes[1].name);
		keys.pressKey('\x1b[6~');
		keys.pressKey('\x1b[6~');
		await ui.waitForFrame((s) => s.includes('› ▸ Approvals'));
		keys.pressEnter();
		await ui.waitForFrame((s) => s.includes('› ▾ Approvals'));
		keys.pressArrow('down');
		await ui.waitForFrame((s) => s.includes('› Finished branch'));
		keys.pressArrow('right');
		await ui.waitForFrame((s) => s.includes('Keep the branch'));
		expect(settings.branch_prompt).toBe('off');
		await keys.typeText('check');
		await ui.waitForFrame((s) => s.includes('› Check command'));
		keys.pressEnter();
		await ui.waitForFrame((s) => s.includes('Enter save'));
		await keys.typeText('pnpm test');
		keys.pressEnter();
		await ui.waitForFrame((s) => s.includes('  pnpm test'));
		expect(store.data.get('check:/w')).toBe('pnpm test');
		keys.pressEscape();
		keys.pressEscape();
		await ui.waitForFrame(
			(s) => !s.includes('Settings') && s.includes('check pnpm test'),
		);
	} finally {
		await ui.dispose();
		chat.dispose();
	}
});

test('the context sidecar setting defaults on, persists, and hides the store from the model when off', async () => {
	const store = memory();
	const settings = new Settings(store, '/w');
	expect(settings.context_sidecar).toBe('on');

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

	await chat.send('one');
	settings.set('context_sidecar', 'off');
	expect(store.data.get('context_sidecar')).toBe('off');
	expect(new Settings(store, '/w').context_sidecar).toBe('off');
	await chat.send('two');
	settings.set('context_sidecar', 'on');
	await chat.send('three');
	expect(seen).toEqual([sidecar, undefined, sidecar]);
});

test('at 24 rows the settings title and the selected last row stay on screen', async () => {
	const settings = new Settings(memory(), '/w');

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

	try {
		ui.mockInput.pressKey('F2');

		const first = await ui.waitForFrame((s) =>
			s.includes('› ▸ Model'),
		);

		expect(first).toContain('Settings');
		// Unfold the last section, then Up from the first heading wraps to
		// its last row.
		ui.mockInput.pressKey('\x1b[5~');
		ui.mockInput.pressEnter();
		await after_fold(ui, (s) => s.includes('Spinner speed'));
		ui.mockInput.pressKey('\x1b[6~');
		await ui.waitForFrame((s) => s.includes('› ▸ Model'));
		ui.mockInput.pressArrow('up');

		const last = await ui.waitForFrame((s) =>
			s.includes('› Spinner speed'),
		);

		expect(last).toContain('Settings');
		expect(last).toContain('Esc close');
		expect(last).not.toContain('▸ Model');
	} finally {
		await ui.dispose();
		chat.dispose();
	}
});

test('Name sessions is on by default and saves when turned off', () => {
	const store = memory();
	const settings = new Settings(store, '/a');
	expect(settings.auto_name).toBe('on');
	settings.set('auto_name', 'off');
	expect(store.data.get('auto_name')).toBe('off');
	expect(new Settings(store, '/a').auto_name).toBe('off');
});

test('the observability retention settings default to 14 days and 100,000 events and save', () => {
	const store = memory();
	const settings = new Settings(store, '/a');
	expect(settings.retention_days).toBe('14');
	expect(settings.retention_events).toBe('100000');
	settings.set('retention_days', '0');
	settings.set('retention_events', '1000000');
	expect(
		settings.shown(fields.find((f) => f.key === 'retention_days')!),
	).toBe('No limit');

	const again = new Settings(store, '/a');
	expect(again.retention_days).toBe('0');
	expect(again.retention_events).toBe('1000000');
});

test('the Database file setting saves to config.json, not the database, and shows the source', () => {
	const config = mkdtempSync(join(tmpdir(), 'svarness-db-setting-'));
	const env = { XDG_CONFIG_HOME: config };
	const settings = new Settings(memory(), '/a');
	const row = fields.find((f) => f.key === 'database_path')!;
	const previous = process.env.XDG_CONFIG_HOME;
	process.env.XDG_CONFIG_HOME = config;

	try {
		settings.use_database(
			database_view({ path: '/state/state.db', source: 'default' }),
		);
		expect(settings.shown(row)).toBe('default');
		expect(row_hint(row, settings.database)).toContain(
			'In use: /state/state.db, from the default.',
		);

		settings.set('database_path', '/data/svarness.db');
		expect(settings.shown(row)).toBe('/data/svarness.db');
		expect(database_location(env)).toEqual({
			path: '/data/svarness.db',
			source: 'saved',
		});
		expect(() =>
			settings.set('database_path', 'relative.db'),
		).toThrow('absolute path');

		settings.set('database_path', '');
		expect(database_location(env).source).toBe('default');
	} finally {
		if (previous === undefined) delete process.env.XDG_CONFIG_HOME;
		else process.env.XDG_CONFIG_HOME = previous;
		rmSync(config, { recursive: true, force: true });
	}
});

test('the session limits default to keeping everything and save', () => {
	const store = memory();
	const settings = new Settings(store, '/a');
	const days = fields.find((f) => f.key === 'session_days')!;
	const undo = fields.find((f) => f.key === 'undo_days')!;
	expect(settings.session_days).toBe('0');
	expect(settings.undo_days).toBe('0');
	expect(settings.shown(days)).toBe('Forever');
	expect(settings.shown(undo)).toBe('Forever');
	settings.set('session_days', '90');
	settings.set('undo_days', '30');
	expect(settings.shown(days)).toBe('90 days');

	const again = new Settings(store, '/a');
	expect(again.session_days).toBe('90');
	expect(again.undo_days).toBe('30');
});

test('the Database file row names an environment override', () => {
	const settings = new Settings(memory(), '/a');
	settings.use_database(
		database_view({ path: '/tmp/x.db', source: 'environment' }),
	);
	const row = fields.find((f) => f.key === 'database_path')!;
	expect(row_hint(row, settings.database)).toContain(
		'In use: /tmp/x.db, from the SVARNESS_DB_PATH environment variable.',
	);
});

for (const width of [66, 100]) {
	test(`F2 shows one Sandbox row that opens its own panel, at width ${width}`, async () => {
		const settings = new Settings(memory(), '/w');

		const chat = new Conversation({
			model: { async reply() {} },
			checker: async () => ({ command: '', exitCode: 0, output: '' }),
		});

		const ui = await testRender(App, {
			width,
			height: 30,
			kittyKeyboard: true,
			props: { conversation: chat, mode: 'Fixture', settings },
		});

		const keys = ui.mockInput;

		try {
			keys.pressKey('F2');
			await ui.waitForFrame((s) => s.includes('› ▸ Model'));
			// The sandbox rows are not in the general list.
			expect(ui.captureCharFrame()).not.toContain(
				'Sandbox providers',
			);
			// PageUp twice from the first heading: Sandboxes and MCP.
			keys.pressKey('\x1b[5~');
			keys.pressKey('\x1b[5~');
			keys.pressEnter();
			await after_fold(ui, mcp_row_shown);
			keys.pressArrow('down');
			await ui.waitForFrame((s) => s.includes('› Sandbox'));
			keys.pressEnter();
			await ui.waitForFrame((s) => s.includes('Settings · Sandbox'));

			const frame = ui.captureCharFrame();

			expect(frame).toContain('› Sandbox providers');
			expect(frame).toContain('Esc back to settings');
			expect(frame).not.toContain('Theme');
			keys.pressArrow('down');
			keys.pressArrow('down');
			keys.pressArrow('down');
			keys.pressArrow('down');
			keys.pressArrow('down');
			keys.pressArrow('down');
			keys.pressArrow('down');
			keys.pressArrow('right');
			await ui.waitForFrame((s) => s.includes('Daily'));
			expect(settings.sandbox_probe).toBe('daily');
			keys.pressEscape();
			await ui.waitForFrame(
				(s) =>
					s.includes('› Sandbox') &&
					!s.includes('Settings · Sandbox'),
			);
			keys.pressEscape();
			await ui.waitForFrame((s) => !s.includes('Settings'));
		} finally {
			await ui.dispose();
			chat.dispose();
		}
	});
}

test('the Sandbox panel shows each image with what its probe found', async () => {
	const settings = new Settings(memory(), '/w');
	const soon: string[] = [];

	settings.set(
		'sandbox_images',
		'docker-cloud=node:22, docker-cloud=bare',
	);
	settings.sandbox = {
		probes: {
			running: false,
			soon: () => void soon.push('probe'),
			results: {
				'docker-cloud': {
					'node:22': {
						at: 1,
						key_id: '',
						contents: 'Debian. Tools: git, tar.',
						missing: [],
						error: null,
						note: null,
					},
					bare: {
						at: 1,
						key_id: '',
						contents: 'Alpine.',
						missing: ['git'],
						error: null,
						note: null,
					},
				},
			},
		},
	};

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
		keys.pressKey('F2');
		await ui.waitForFrame((s) => s.includes('› ▸ Model'));
		keys.pressKey('\x1b[5~');
		keys.pressKey('\x1b[5~');
		keys.pressEnter();
		await after_fold(ui, mcp_row_shown);
		keys.pressArrow('down');
		keys.pressEnter();
		await ui.waitForFrame((s) => s.includes('Settings · Sandbox'));

		const frame = ui.captureCharFrame();

		expect(frame).toContain(
			'docker-cloud node:22 · passed · Debian. Tools: git, tar.',
		);
		expect(frame).toContain('docker-cloud bare · not used · no git');
		keys.pressArrow('down');
		keys.pressArrow('down');
		keys.pressArrow('down');
		keys.pressArrow('right');
		await ui.waitForFrame((s) => s.includes('Sandbox size'));
		expect(soon).toEqual(['probe']);
	} finally {
		await ui.dispose();
		chat.dispose();
	}
});

test('the MCP servers panel lists each server and turns it on and off', async () => {
	const settings = new Settings(memory(), '/w');
	const toggled: string[] = [];

	settings.mcp = {
		get list() {
			return [
				{
					name: 'docs',
					source: 'user' as const,
					state: 'connected' as const,
					tools: 3,
					exposure: 'direct' as const,
				},
			];
		},
		error: '',
		async toggle(name) {
			toggled.push(name);
		},
	};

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
		keys.pressKey('F2');
		await ui.waitForFrame((s) => s.includes('› ▸ Model'));
		// MCP servers follows Sandbox in its section.
		keys.pressKey('\x1b[5~');
		keys.pressKey('\x1b[5~');
		keys.pressEnter();
		await after_fold(ui, mcp_row_shown);
		keys.pressArrow('down');
		keys.pressArrow('down');
		await ui.waitForFrame((s) => s.includes('› MCP servers'));
		keys.pressEnter();
		await ui.waitForFrame((s) =>
			s.includes('Settings · MCP servers'),
		);
		expect(ui.captureCharFrame()).toContain('On · 3 tools');
		keys.pressArrow('right');
		await ui.waitForFrame(() => toggled.length > 0);
		expect(toggled).toEqual(['docs']);
		keys.pressEscape();
		await ui.waitForFrame(
			(s) =>
				s.includes('› MCP servers') &&
				!s.includes('Settings · MCP servers'),
		);
	} finally {
		await ui.dispose();
		chat.dispose();
	}
});

test('typing in settings filters the rows, sandbox fields included', async () => {
	const settings = new Settings(memory(), '/w');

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
		keys.pressKey('F2');
		await ui.waitForFrame((s) => s.includes('› ▸ Model'));
		await keys.typeText('network');
		await ui.waitForFrame((s) => s.includes('› Sandbox network'));
		expect(ui.captureCharFrame()).not.toContain('Theme');
		keys.pressArrow('right');
		await ui.waitForFrame(() => settings.sandbox_network === 'none');
		// Esc clears the filter, then closes.
		keys.pressEscape();
		await ui.waitForFrame((s) => s.includes('› ▸ Model'));
		await keys.typeText('zzz');
		await ui.waitForFrame((s) => s.includes('No matches'));
		keys.pressEscape();
		keys.pressEscape();
		await ui.waitForFrame((s) => !s.includes('Settings'));
	} finally {
		await ui.dispose();
		chat.dispose();
	}
});

test('every row of the first screen is in one section, and a section lists only its rows', () => {
	const settings = new Settings(memory(), '/w');

	settings.catalog = {
		provider_name: (id) => id,
		model: () => ({ thinking: ['off', 'low'] }),
	};
	const rows = settings_rows(settings, undefined, '');
	const heads = rows.filter((r) => r.kind === 'heading');

	expect(heads.map((h) => h.label.slice(2))).toEqual(
		settings_sections.map((s) => s.title),
	);

	const keys: string[] = settings_sections.flatMap((s) => s.keys);

	expect(new Set(keys).size).toBe(keys.length);

	// One section is open at a time: unfold each to read its rows.
	const placed = settings_sections.flatMap((s) => {
		settings.folds.set(s.id, false);

		return settings_rows(settings, undefined, '').filter(
			(r) => r.kind !== 'heading',
		);
	});

	expect(placed.map((r) => r.key).sort()).toEqual([...keys].sort());
});

test('sections start folded, unfolding one folds the one that was open, and search ignores folding', () => {
	const settings = new Settings(memory(), '/w');

	const keys = () =>
		settings_rows(settings, undefined, '').map((r) => r.key);

	expect(keys()).toEqual(
		settings_sections.map((s) => `section:${s.id}`),
	);
	settings.folds.set('appearance', false);
	expect(keys()).toContain('theme');
	settings.folds.set('shell', false);
	expect(keys()).toContain('shell_env');
	expect(keys()).not.toContain('theme');

	const rows = settings_rows(settings, undefined, '');

	expect(rows.map((r) => r.key)).toContain('section:appearance');
	expect(rows.map((r) => r.key)).not.toContain('theme');
	expect(
		rows.find((r) => r.key === 'section:appearance')?.label,
	).toBe('▸ Appearance');

	const found = settings_rows(settings, undefined, 'theme');

	expect(found.map((r) => r.key)).toEqual(['theme']);
});

test('Enter unfolds a section and folds the one that was open, PageDown jumps to the next, and the fold is kept', async () => {
	const settings = new Settings(memory(), '/w');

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
		keys.pressKey('F2');
		await ui.waitForFrame((s) => s.includes('› ▸ Model'));
		keys.pressKey('\x1b[6~');
		await ui.waitForFrame((s) => s.includes('› ▸ Approvals'));
		keys.pressKey('\x1b[6~');
		await ui.waitForFrame((s) => s.includes('› ▸ Turns and agents'));
		expect(ui.captureCharFrame()).not.toContain('Agents at once');
		keys.pressEnter();

		// The rows come a few at a time: the last one ends the unfold.
		const open = await after_fold(
			ui,
			(s) =>
				s.includes('› ▾ Turns and agents') &&
				s.includes('Name sessions'),
		);

		expect(open).toContain('Agents at once');
		expect(settings.folds.has('turns')).toBe(false);
		keys.pressArrow('left');
		await after_fold(
			ui,
			(s) =>
				s.includes('› ▸ Turns and agents') &&
				!s.includes('Agents at once'),
		);
		keys.pressArrow('right');
		await ui.waitForFrame((s) => s.includes('› ▾ Turns and agents'));
		// Unfolding Approvals, above it, folds it; the selection stays on
		// the Approvals heading while the rows below it change.
		keys.pressKey('\x1b[5~');
		await ui.waitForFrame((s) => s.includes('› ▸ Approvals'));
		keys.pressEnter();
		await after_fold(
			ui,
			(s) =>
				s.includes('› ▾ Approvals') &&
				s.includes('▸ Turns and agents') &&
				!s.includes('Agents at once'),
		);
		expect(settings.folds.has('turns')).toBe(true);
		keys.pressEscape();
		await ui.waitForFrame((s) => !s.includes('Settings'));
		keys.pressKey('F2');
		await ui.waitForFrame((s) => s.includes('▾ Approvals'));
	} finally {
		await ui.dispose();
		chat.dispose();
	}
});
