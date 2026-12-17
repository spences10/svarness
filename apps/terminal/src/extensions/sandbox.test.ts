import { sandbox_settings } from '@svarness/app/settings/sandbox-fields';
import { Settings } from '@svarness/app/settings/settings.svelte';
import { until } from '@svarness/test-support';
import { execFileSync } from 'node:child_process';
import {
	existsSync,
	mkdirSync,
	readFileSync,
	statSync,
	symlinkSync,
	writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { expect, test, vi } from 'vite-plus/test';
import {
	extension_workspace,
	render_extension,
} from '../test/extensions.ts';
import {
	extensions,
	MountedExtensions,
	start_extensions,
	user,
} from './index.ts';

const bundles = extensions.filter((item) => item.id === 'sandbox');
const sandbox_test = test.runIf(bundles.length > 0);

const source = new URL(
	'../../../../extensions/sandbox/src/',
	import.meta.url,
);

sandbox_test(
	'an offline workspace survives manager unload and returns its changes',
	async () => {
		const { cwd } = extension_workspace();
		const { auth_path } = extension_workspace();
		const settings = new Settings();

		const git = (...args: string[]) =>
			execFileSync('git', args, { cwd, encoding: 'utf8' });

		git('init', '-q', '-b', 'main');
		git('config', 'user.name', 'Test');
		git('config', 'user.email', 'offline@example.com');
		git('config', 'commit.gpgsign', 'false');
		git('commit', '-q', '--allow-empty', '-m', 'base');

		const { user: slot } = start_extensions(
			{ cwd, auth_path, sandbox: () => sandbox_settings(settings) },
			bundles,
		);

		settings.sandbox = () => slot.found.sandbox;
		await slot.ready;

		const { offline_test_entry } = await import(
			new URL('testing/offline-provider.ts', source).href
		);

		await slot.found.register((api) =>
			api.register_sandbox_provider(offline_test_entry),
		);
		const manager = slot.found.sandbox!;
		expect(() => settings.set('sandbox_images', 'bad')).toThrow(
			'provider=image',
		);
		settings.set('sandbox_providers', 'offline-test');
		settings.set('sandbox_images', 'offline-test=base');
		manager.probe();
		await until(() =>
			manager.report().some((line) => line.includes('base · passed')),
		);
		const box = await manager.workspaces.open('offline-test', 'ada');

		try {
			expect(manager.time_of('ada')).toBeGreaterThanOrEqual(0);
			slot.found.dispose();
			expect(settings.sandbox()).toBeUndefined();
			expect(existsSync(box.remote.root)).toBe(true);
			await box.remote.write_file(
				'note',
				Buffer.from('still running'),
			);
		} finally {
			await box.close();
		}

		expect(git('show', 'agents/ada:note')).toBe('still running');
		expect(existsSync(box.remote.root)).toBe(false);
		expect(manager.time_of('ada')).toBeGreaterThanOrEqual(0);
	},
);

async function setup_prototype() {
	const session = await import(
		new URL('setup/session.ts', source).href
	);

	return session.SandboxSetup.prototype;
}

async function sandbox_screen(width: number, prompt = true) {
	const workspace = extension_workspace();

	const runtime = start_extensions(
		{
			...workspace,
			session: () => 'one',
			sandbox_prompt: () => prompt,
		},
		bundles,
	);

	await runtime.user.ready;
	expect(runtime.user.found.failed).toEqual([]);

	return {
		path: join(workspace.cwd, 'sandboxes.json'),
		...(await render_extension(runtime, width)),
	};
}

sandbox_test.each([60, 120])(
	'reload scopes the recovery picker; /sandbox clean does not (%i wide)',
	async (width) => {
		const setup = await setup_prototype();

		const found = (agent: string) => ({
			sandboxes: [
				{ provider: 'daytona', label: 'Daytona', name: agent, agent },
			],
			failed: [],
		});

		using scans = vi
			.spyOn(setup, 'left_over')
			.mockResolvedValueOnce(found('mine'))
			.mockResolvedValueOnce(found('theirs'));

		using removal = vi.spyOn(setup, 'remove').mockResolvedValue({
			deleted: 1,
			branches: ['agents/theirs'],
			kept: [],
		});

		const { frame, gone, keys } = await sandbox_screen(width);
		await frame('delete mine');
		keys.pressEscape();
		await gone('delete mine');
		await keys.typeText('/sandbox clean');
		keys.pressEnter();
		await frame('delete theirs');
		keys.pressEnter();
		await frame('Deleted 1 sandbox; changes on agents/theirs.');
		expect(scans.mock.calls.map(([session]) => session)).toEqual([
			'one',
			undefined,
		]);
		expect(removal).toHaveBeenCalledOnce();
		expect(removal).toHaveBeenCalledWith([
			expect.objectContaining({ agent: 'theirs' }),
		]);
	},
);

sandbox_test(
	'the Left-over sandbox prompt setting stops the panel at start',
	async () => {
		const setup = await setup_prototype();
		using scans = vi.spyOn(setup, 'left_over');

		const mounted = async (prompt: boolean) => {
			const { dispose } = await sandbox_screen(80, prompt);
			await dispose();
		};

		await mounted(false);
		expect(scans).not.toHaveBeenCalled();
		await mounted(true);
		expect(scans).toHaveBeenCalledOnce();
	},
);

sandbox_test.each([60, 120])(
	'/sandbox key takes a key as dots and stores it (%i wide)',
	async (width) => {
		const { path, frame, keys } = await sandbox_screen(width);
		expect(existsSync(path)).toBe(false);
		await keys.typeText('/sandbox key daytona');
		keys.pressEnter();
		const panel = await frame('Sandbox key · Daytona');
		expect(
			panel.match(/╭[^\n]*Sandbox key · Daytona[^\n]*╮/)?.[0],
		).toHaveLength(Math.min(72, width));
		await keys.typeText('dtn_');
		await keys.pasteBracketedText('se\ncret ');
		expect(await frame('•')).not.toContain('dtn_secret');
		keys.pressEnter();
		expect(await frame('Saved the Daytona key')).not.toContain(
			'dtn_secret',
		);
		expect(statSync(path).mode & 0o777).toBe(0o600);
		expect(JSON.parse(readFileSync(path, 'utf8'))).toEqual({
			keys: { daytona: 'dtn_secret' },
		});
	},
);

sandbox_test(
	'/sandbox refuses a linked credential file without changing it',
	async () => {
		const workspace = extension_workspace();
		const target = join(workspace.cwd, 'other.json');

		const content = JSON.stringify({
			keys: { daytona: 'synthetic-key' },
		});

		writeFileSync(target, content);
		symlinkSync(target, join(workspace.cwd, 'sandboxes.json'));
		const slot = start_extensions(workspace, bundles).user;
		const errors: string[] = [];
		slot.notify = (error) => errors.push(error);

		try {
			await slot.ready;
			await slot.run('sandbox', 'forget daytona');
			expect(errors.join(' ')).toContain('symbolic link');
			expect(readFileSync(target, 'utf8')).toBe(content);
		} finally {
			slot.found.dispose();
		}
	},
);

const offline = JSON.stringify(
	new URL('testing/offline-provider.ts', source).href,
);

function write_providers(cwd: string, name: string) {
	const personal = join(cwd, 'extensions');
	const project = join(cwd, '.svarness', 'extensions');

	mkdirSync(personal);
	mkdirSync(project, { recursive: true });
	writeFileSync(
		join(project, 'project.ts'),
		`
		import { offline_test_entry } from ${offline};
		export default api => api.register_sandbox_provider({ ...offline_test_entry, id: 'project' });
	`,
	);
	writeFileSync(
		join(personal, 'provider.ts'),
		`
		import { offline_test_entry } from ${offline};
		export default async api => {
			const create = await offline_test_entry.load();
			api.register_sandbox_provider({
				...offline_test_entry,
				load: async () => options => ({
					...create(options),
					list: async () => [{ name: '${name}', session: 'mine' }],
				}),
			});
		};
	`,
	);
}

sandbox_test(
	'startup waits for the user provider, skips untrusted files and scopes recovery to this session',
	async () => {
		const workspace = extension_workspace();

		const { sandbox_name } = await import(
			new URL('setup/workspace.ts', source).href
		);

		const name = sandbox_name(workspace.cwd, 'ada');
		write_providers(workspace.cwd, name);

		let session: string | undefined;

		const slots = start_extensions(
			{
				...workspace,
				session: () => session,
				sandbox: () => ({
					providers: 'offline-test, project',
					network: 'open',
					size: 'default',
					probe: 'off',
					limit: '1',
					images: '',
					sites: '',
					life: '',
				}),
			},
			[...bundles, user],
		);

		const panels: object[] = [];

		session = 'mine';

		const part = new MountedExtensions(slots, {
			report: () => {},
			open_panel(panel) {
				panels.push(panel.props);

				return { close() {}, waiting: () => false };
			},
		});

		await slots.user.ready;
		const places = slots.user.found.sandbox?.workspaces;

		try {
			expect(slots.user.found.failed).toEqual([]);
			const status = await part.run('sandbox', '');
			expect(places?.providers()).toEqual(['offline-test']);
			expect(status).toMatchObject({
				text: expect.stringContaining('offline-test) · ready'),
			});
			await until(() => panels.length === 1);
			expect(panels[0]).toMatchObject({
				spec: {
					kind: 'pick',
					options: expect.arrayContaining([
						expect.objectContaining({
							id: `offline-test/${name}`,
							label: 'Bring back and delete ada',
						}),
					]),
				},
			});
		} finally {
			part.dispose();
			expect(places?.providers()).toEqual([]);
		}
	},
);
