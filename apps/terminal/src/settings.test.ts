import { Conversation, type ContextStore } from '@svarness/core';
import type { SettingsStore } from '@svarness/settings';
import { expect, test } from 'bun:test';
import { testRender } from 'opentui-svelte';
import App from './app.svelte';
import { settings_rows } from './settings-rows';
import { settings_sections } from './settings-sections';
import { Settings } from './settings.svelte';
import { gated_context } from './turn-settings';
import { themes } from '@svarness/view';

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

test('tool rounds Off round-trips and means unlimited', () => {
	const store = memory();
	const settings = new Settings(store, '/a');
	expect(settings.turn_options.rounds()).toBe(100);
	settings.set('tool_rounds', 'off');
	expect(store.data.get('tool_rounds')).toBe('off');

	const again = new Settings(store, '/a');
	expect(again.tool_rounds).toBe('off');
	expect(again.turn_options.rounds()).toBe(Infinity);
});

test('Keep when compacting round-trips and reaches the compaction settings', () => {
	const store = memory();
	const settings = new Settings(store, '/a');
	expect(settings.turn_options.compaction()).toEqual({
		enabled: true,
	});
	settings.set('compaction_keep', '40000');
	expect(store.data.get('compaction_keep')).toBe('40000');
	expect(new Settings(store, '/a').turn_options.compaction()).toEqual(
		{
			enabled: true,
			keep_recent_tokens: 40000,
		},
	);
	settings.set('compaction', 'off');
	expect(settings.turn_options.compaction()).toEqual({
		enabled: false,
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

test('queue delivery settings default to Pi-style follow-ups and joined steering, and round-trip', () => {
	const store = memory();
	const settings = new Settings(store, '/a');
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

test('shell settings default to following the edit mode and feed the review rules', () => {
	const store = memory();
	const settings = new Settings(store, '/a');

	expect(settings.rules).toEqual({
		outside_writes: true,
		commands: undefined,
	});
	expect(settings.shell_lists.allow).toContain('git status');
	expect(settings.shell_lists.hidden).toContain('*TOKEN*');

	settings.set('shell_review', 'always');
	settings.set('shell_allow', 'bun test, !ls');
	settings.set('shell_env', '*_DSN');
	expect(settings.rules).toEqual({
		outside_writes: true,
		commands: 'always',
	});
	expect(settings.shell_lists.allow).toContain('bun test');
	expect(settings.shell_lists.allow).not.toContain('ls');
	expect(settings.shell_lists.hidden).toContain('*_DSN');
	expect(store.data.get('shell_review')).toBe('always');

	settings.set('shell_review', 'destructive');
	expect(settings.rules.commands).toBe('destructive');
	expect(new Settings(store, '/a').rules.commands).toBe(
		'destructive',
	);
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
			(s) => s.includes('Settings') && s.includes('› ▾ Model'),
		);
		// PageUp from the first heading wraps to the last section.
		keys.pressKey('\x1b[5~');
		await ui.waitForFrame((s) => s.includes('› ▾ Appearance'));
		keys.pressArrow('down');
		await ui.waitForFrame((s) => s.includes('› Theme'));
		keys.pressArrow('right');
		await ui.waitForFrame((s) => s.includes(themes[1].name));
		expect(store.data.get('theme')).toBe(themes[1].name);
		keys.pressKey('\x1b[6~');
		keys.pressKey('\x1b[6~');
		keys.pressArrow('down');
		await ui.waitForFrame((s) => s.includes('› Approvals'));
		keys.pressEnter();
		await ui.waitForFrame((s) => s.includes('Settings · Approvals'));
		keys.pressArrow('right');
		await ui.waitForFrame((s) => s.includes('Ask first'));
		expect(chat.mode).toBe('ask');
		keys.pressEscape();
		await ui.waitForFrame((s) => s.includes('› Approvals'));
		await keys.typeText('check');
		await ui.waitForFrame((s) => s.includes('› Check command'));
		keys.pressEnter();
		await ui.waitForFrame((s) => s.includes('Enter save'));
		await keys.typeText('bun test');
		keys.pressEnter();
		await ui.waitForFrame((s) => s.includes('  bun test'));
		expect(store.data.get('check:/w')).toBe('bun test');
		keys.pressEscape();
		keys.pressEscape();
		await ui.waitForFrame(
			(s) => !s.includes('Settings') && s.includes('check bun test'),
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
			s.includes('› ▾ Model'),
		);

		expect(first).toContain('Settings');
		ui.mockInput.pressArrow('up');

		const last = await ui.waitForFrame((s) =>
			s.includes('› Spinner speed'),
		);

		expect(last).toContain('Settings');
		expect(last).toContain('Esc close');
		expect(last).not.toContain('▾ Model');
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
			await ui.waitForFrame((s) => s.includes('› ▾ Model'));
			// The sandbox rows are not in the general list.
			expect(ui.captureCharFrame()).not.toContain(
				'Sandbox providers',
			);
			// PageUp twice from the first heading: Sandboxes and MCP.
			keys.pressKey('\x1b[5~');
			keys.pressKey('\x1b[5~');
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
		await ui.waitForFrame((s) => s.includes('› ▾ Model'));
		keys.pressKey('\x1b[5~');
		keys.pressKey('\x1b[5~');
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
		await ui.waitForFrame((s) => s.includes('› ▾ Model'));
		// MCP servers follows Sandbox in its section.
		keys.pressKey('\x1b[5~');
		keys.pressKey('\x1b[5~');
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
		await ui.waitForFrame((s) => s.includes('› ▾ Model'));
		await keys.typeText('network');
		await ui.waitForFrame((s) => s.includes('› Sandbox network'));
		expect(ui.captureCharFrame()).not.toContain('Theme');
		keys.pressArrow('right');
		await ui.waitForFrame(() => settings.sandbox_network === 'none');
		// Esc clears the filter, then closes.
		keys.pressEscape();
		await ui.waitForFrame((s) => s.includes('› ▾ Model'));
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

	const placed = rows.filter((r) => r.kind !== 'heading');

	expect(placed.map((r) => r.key).sort()).toEqual([...keys].sort());
});

test('a folded section hides its rows and search ignores folding', () => {
	const settings = new Settings(memory(), '/w');

	settings.folds.set('appearance', true);

	const rows = settings_rows(settings, undefined, '');

	expect(rows.map((r) => r.key)).toContain('section:appearance');
	expect(rows.map((r) => r.key)).not.toContain('theme');
	expect(
		rows.find((r) => r.key === 'section:appearance')?.label,
	).toBe('▸ Appearance');

	const found = settings_rows(settings, undefined, 'theme');

	expect(found.map((r) => r.key)).toEqual(['theme']);
});

test('Enter folds a section, PageDown jumps to the next, and the fold is kept', async () => {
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
		await ui.waitForFrame((s) => s.includes('› ▾ Model'));
		keys.pressKey('\x1b[6~');
		await ui.waitForFrame((s) => s.includes('› ▾ Approvals'));
		keys.pressKey('\x1b[6~');
		await ui.waitForFrame((s) => s.includes('› ▾ Turns and agents'));
		expect(ui.captureCharFrame()).toContain('Tool rounds per turn');
		keys.pressEnter();

		const folded = await ui.waitForFrame((s) =>
			s.includes('› ▸ Turns and agents'),
		);

		expect(folded).not.toContain('Tool rounds per turn');
		expect(settings.folds.has('turns')).toBe(true);
		keys.pressArrow('right');
		await ui.waitForFrame((s) => s.includes('› ▾ Turns and agents'));
		keys.pressArrow('left');
		await ui.waitForFrame((s) => s.includes('› ▸ Turns and agents'));
		keys.pressEscape();
		await ui.waitForFrame((s) => !s.includes('Settings'));
		keys.pressKey('F2');
		await ui.waitForFrame((s) => s.includes('▸ Turns and agents'));
	} finally {
		await ui.dispose();
		chat.dispose();
	}
});
