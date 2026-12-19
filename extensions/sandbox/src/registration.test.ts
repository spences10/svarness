import { dirname } from 'node:path';
import type {
	ExtensionInput,
	ExtensionSetting,
	ExtensionSettingsGroup,
	SandboxManager,
} from 'svarness';
import { expect, onTestFinished, test, vi } from 'vite-plus/test';
import register, { type Ready } from './registration.ts';
import { register_preferences } from './setup/preferences.ts';
import { sandbox_name } from './setup/workspace.ts';
import {
	create_offline_test_provider,
	offline_test_entry,
} from './testing/offline-provider.ts';
import { test_key_file } from './testing/private-file.ts';
import { git_helpers } from './testing/repo.ts';

function fields(saved: Record<string, string> = {}) {
	const registered = new Map<
		string,
		ExtensionSetting | ExtensionInput<string>
	>();
	let group: ExtensionSettingsGroup | undefined;

	return {
		api: {
			register_setting(
				field: ExtensionSetting | ExtensionInput<string>,
			) {
				expect(registered.has(field.key)).toBe(false);
				registered.set(field.key, field);
				return () => saved[field.key] ?? field.default;
			},
			register_settings_group(panel: ExtensionSettingsGroup) {
				expect(group).toBeUndefined();
				group = panel;
			},
		},
		group: () => group,
		registered,
		change(key: string, value: string) {
			const field = registered.get(key)!;
			if ('options' in field)
				expect(field.options.map((option) => option.value)).toContain(
					value,
				);
			else {
				const error = field.validate?.(value);
				if (error) return error;
			}
			saved[key] = value;
			group?.on_change?.(key);
		},
	};
}

test('one group reads all ten preferences and requests probes only for relevant changes', () => {
	const { api, change, registered, group } = fields();
	const probe = vi.fn();
	const preferences = register_preferences(api, () => [], probe);
	expect(registered.size).toBe(10);
	for (const field of registered.values())
		expect(field.group).toBe(group()!.key);
	expect(preferences.settings()).toEqual({
		providers: '',
		images: '',
		size: 'default',
		network: 'open',
		sites: '',
		limit: 'off',
		life: 'provider',
		probe: 'change',
	});
	expect(preferences.user_files()).toBe(false);
	expect(preferences.prompt()).toBe(true);
	expect(change('sandbox_images', 'broken')).toContain(
		'provider=image',
	);
	expect(preferences.settings().images).toBe('');
	change('sandbox_size', '2');
	change('sandbox_network', 'allow');
	change('sandbox_sites', 'example.com');
	change('sandbox_limit', '4');
	change('sandbox_life', '24');
	change('sandbox_user_files', 'on');
	change('sandbox_prompt', 'off');
	expect(preferences.user_files()).toBe(true);
	expect(preferences.prompt()).toBe(false);
	expect(probe).not.toHaveBeenCalled();
	change('sandbox_providers', 'offline-test');
	expect(probe).toHaveBeenCalledTimes(1);
	change('sandbox_images', 'offline-test=dev');
	expect(probe).toHaveBeenCalledTimes(2);
	change('sandbox_probe', 'weekly');
	expect(probe).toHaveBeenCalledTimes(3);
	expect(preferences.settings()).toEqual({
		providers: 'offline-test',
		images: 'offline-test=dev',
		size: '2',
		network: 'allow',
		sites: 'example.com',
		limit: '4',
		life: '24',
		probe: 'weekly',
	});
});

function install({
	legacy = false,
	interactive = true,
	saved = {},
	file = test_key_file(),
}: {
	legacy?: boolean;
	interactive?: boolean;
	saved?: Record<string, string>;
	file?: ReturnType<typeof test_key_file>;
} = {}) {
	const cwd = dirname(file.path);
	const controls = fields(saved);
	const private_file = vi.fn(() => file);
	let manager!: SandboxManager;
	let start!: Ready;
	const panel = vi.fn(async () => undefined);
	const prompt = vi.fn(() => false);
	const list = vi.fn(async () => [
		{ name: sandbox_name(cwd, 'worker'), session: 'session' },
	]);
	const open = vi.fn(async () => {
		throw new Error('Offline image');
	});
	const settings = vi.fn(() => ({
		providers: 'offline-test',
		images: 'offline-test=old',
		size: 'default',
		network: 'open',
		sites: '',
		limit: 'off',
		life: 'provider',
		probe: 'off',
	}));

	register({
		cwd,
		config_dir: cwd,
		interactive,
		settings_groups: legacy ? undefined : true,
		helpers: {
			...git_helpers,
			private_file,
			async fetch_no_idle_timeout() {
				throw new Error('Unexpected HTTP');
			},
		},
		sandbox_providers: () => [
			{
				...offline_test_entry,
				load: async () => (options) => ({
					...create_offline_test_provider(options),
					open,
					list,
				}),
			},
		],
		on(_, handler) {
			start = handler;
		},
		register_command() {},
		register_sandbox_manager(create) {
			manager = create({
				settings,
				prompt,
				session: () => 'session',
				live: () => new Set(),
				changed() {},
			});
		},
		register_setting(field) {
			expect(manager).toBeDefined();
			return controls.api.register_setting(field);
		},
		register_settings_group: controls.api.register_settings_group,
	});

	let report: readonly string[] = [];
	const finished = Promise.withResolvers<void>();
	const stop = controls.group()?.subscribe((_, lines = []) => {
		report = lines;
		if (lines[0]?.includes('Offline image')) finished.resolve();
	});
	if (stop) onTestFinished(stop);

	return {
		manager,
		private_file,
		controls,
		open,
		panel,
		prompt,
		list,
		settings,
		stop,
		report: () => report,
		finished: finished.promise,
		ready: () =>
			start({
				ui: { panel, notify() {} },
				signal: new AbortController().signal,
			}),
	};
}

test('registration declares every saved provider key for masking without rewriting the file', () => {
	const file = test_key_file();
	const text = JSON.stringify({
		keys: { daytona: 'saved', former: 'old' },
	});
	file.write(text);
	const { private_file, manager } = install({ file });
	expect(private_file).toHaveBeenCalledWith(file.path, {
		redact: [['keys', '*']],
	});
	expect(manager.workspaces.providers()).toEqual(['daytona']);
	expect(file.read()).toBe(text);
});

test('saved Off is respected before ready; one due probe publishes progress and persists across reload', async () => {
	const file = test_key_file();
	const saved = {
		sandbox_providers: 'offline-test',
		sandbox_images: 'offline-test=dev',
		sandbox_probe: 'off',
		sandbox_prompt: 'off',
		sandbox_user_files: 'on',
	};
	const first = install({ file, saved });
	expect(first.manager.probe).toBeUndefined();
	expect(first.manager.user_files?.()).toBe(true);
	expect(first.manager.workspaces.providers()).toEqual([
		'offline-test',
	]);
	await first.ready();
	expect(first.list).not.toHaveBeenCalled();
	expect(first.settings).not.toHaveBeenCalled();
	expect(first.prompt).not.toHaveBeenCalled();
	first.controls.change('sandbox_user_files', 'off');
	expect(first.manager.user_files?.()).toBe(false);
	first.controls.change('sandbox_images', 'offline-test=next');
	expect(first.report()[0]).toContain('next · not probed');
	expect(first.open).not.toHaveBeenCalled();
	first.controls.change('sandbox_probe', 'change');
	expect(first.report()[0]).toBe('Probing now…');
	await first.finished;
	expect(first.open).toHaveBeenCalledOnce();
	expect(first.report()[0]).toContain('next · not used');
	first.stop!();
	const next = install({ file, saved });
	expect(next.manager.user_files?.()).toBe(false);
	await next.ready();
	await next.finished;
	expect(next.report()).toEqual(first.report());
	expect(next.open).not.toHaveBeenCalled();
});

test.each([true, false])(
	'saved recovery prompt respects interactive=%s',
	async (interactive) => {
		const instance = install({
			interactive,
			saved: { sandbox_providers: 'offline-test' },
		});
		await instance.ready();
		expect(instance.panel).toHaveBeenCalledTimes(interactive ? 1 : 0);
		expect(instance.list).toHaveBeenCalledTimes(interactive ? 1 : 0);
		expect(instance.open).not.toHaveBeenCalled();
	},
);

test('without the capability only the legacy host controls settings, probes and recovery', async () => {
	const { manager, controls, prompt, open, ready } = install({
		legacy: true,
	});
	expect(controls.group()).toBeUndefined();
	expect(controls.registered.size).toBe(0);
	expect(manager.user_files).toBeUndefined();
	expect(manager.workspaces.text()).toContain('image old');
	expect(() => manager.validate_images!('invalid')).toThrow(
		'provider=image',
	);
	expect(manager.report!()[0]).toContain('old · not probed');
	await ready();
	expect(prompt).toHaveBeenCalledOnce();
	expect(open).not.toHaveBeenCalled();
});
