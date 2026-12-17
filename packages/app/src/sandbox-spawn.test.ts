import type {
	ExtensionSandboxProvider,
	SandboxManager,
	SandboxSettingsText,
} from '@svarness/domain/extension-sandbox';
import { rejects } from 'node:assert/strict';
import { existsSync, readdirSync } from 'node:fs';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, onTestFinished, test } from 'vite-plus/test';
import { agent_sandboxes, context_at } from './box-agent.ts';
import { private_file } from './extensions/credentials.ts';
import { has_sandbox, sandbox_module } from './test/sandbox.ts';

const sandbox_test = test.runIf(has_sandbox);
const signal = new AbortController().signal;
const settings = { sandbox_user_files: 'off' };

const no_context = () => {
	throw new Error('Sandbox user files are off.');
};

const stored: SandboxSettingsText = {
	providers: 'offline-test',
	images: '',
	size: 'default',
	network: 'open',
	sites: '',
	limit: 'off',
	life: 'provider',
	probe: 'change',
};

async function sandbox_session() {
	const base = await mkdtemp(
		join(tmpdir(), 'svarness-sandbox-spawn-'),
	);

	onTestFinished(() => rm(base, { recursive: true, force: true }));
	const repo = join(base, 'repo');

	const { git_helpers, init_repo, put } =
		await sandbox_module('testing/repo');

	const { run_git } = await sandbox_module('git');

	const git = (...args: string[]): Promise<string> =>
		run_git(repo, args);

	await init_repo(repo);
	await put(repo, 'README.md', 'readme\n');
	await git('add', '-A');
	await git('commit', '-q', '-m', 'first');

	const manager = await sandbox_module('setup/session');

	const { parse_sandbox_settings } =
		await sandbox_module('setup/settings');

	const {
		offline_test_entry,
	}: { offline_test_entry: ExtensionSandboxProvider } =
		await sandbox_module('testing/offline-provider');

	const file = private_file(join(base, 'config', 'sandboxes.json'));

	const session = (providers = stored.providers) =>
		new manager.SandboxSetup({
			file,
			cwd: repo,
			helpers: git_helpers,
			sandbox: () => parse_sandbox_settings({ ...stored, providers }),
		});

	const setup = session();
	setup.registered_providers = () => [offline_test_entry];

	const places = agent_sandboxes(
		() => setup.places(),
		settings,
		no_context,
	);

	return {
		base,
		repo,
		git,
		session,
		setup,
		places,
		offline_test_entry,
	};
}

test('no sandbox provider is offered without the extension', async () => {
	const places = agent_sandboxes(
		() => undefined,
		settings,
		no_context,
	);

	expect(places.providers()).toEqual([]);
	expect(places.text()).toBe('');
	await rejects(
		places.open('daytona', 'bo'),
		/No sandbox provider daytona is ready/,
	);
});

sandbox_test(
	'the adapter follows the active sandbox provider and refuses unavailable providers',
	async () => {
		const { setup } = await sandbox_session();
		let current: SandboxManager['workspaces'] | undefined;

		const places = agent_sandboxes(
			() => current,
			settings,
			no_context,
		);

		expect(places.providers()).toEqual([]);
		current = setup.places();
		expect(places.providers()).toEqual(['offline-test']);

		for (const fact of [
			'Sandbox providers an agent can run in: offline-test',
			'for untrusted code',
			'sandbox provider keys stay out',
			'Extension tools stay on the host',
			'Leave push or deploy steps on the host',
			'Its changes come back as branch agents/<name>',
		])
			expect(places.text()).toContain(fact);
		await rejects(
			places.open('daytona', 'bo'),
			/No sandbox provider daytona is ready/,
		);
		current = undefined;
		expect(places.text()).toBe('');
	},
);

sandbox_test(
	'sandbox tools work outside the checkout and return one commit on close',
	async () => {
		const { setup, git, places, repo, session } =
			await sandbox_session();

		const workspace = await places.open('offline-test', 'ada');
		const { writer, shell, tools, place } = workspace.ports;
		expect(workspace.ports.sandbox).toBe(true);
		expect(workspace.intro).toContain(place!.root);
		expect(workspace.intro).toContain('agents/ada');
		expect(await tools!.read('README.md', signal)).toBe('readme\n');
		expect(await writer!.write('a.txt', null, 'a\n', signal)).toBe(
			'applied',
		);

		const command = await shell!.run('echo b > b.txt', {
			signal,
			timeout_ms: 5000,
			on_output: () => {},
		});

		expect(command.exit_code).toBe(0);
		expect(await tools!.read('b.txt', signal)).toBe('b\n');
		expect(await git('branch', '--list', 'agents/*')).toBe('');

		const sandboxes = setup.folder;
		setup.live = () => new Set(['ada']);
		expect(readdirSync(sandboxes)).toHaveLength(1);
		expect((await setup.left_over()).sandboxes).toEqual([]);

		expect(setup.time_of('ada')).toBeGreaterThanOrEqual(0);
		expect(setup.time_of('nobody')).toBeUndefined();

		const other = session();
		other.registered_providers = setup.registered_providers;
		const { claim_owner } = await sandbox_module('setup/owners');
		const name = readdirSync(sandboxes)[0];

		claim_owner(setup.owners, name, process.ppid);
		expect(
			(
				await other.remove([
					{
						provider: 'offline-test',
						label: 'Offline test provider',
						name,
						agent: 'ada',
					},
				])
			).kept[0].error,
		).toContain('another svarness window');
		expect(readdirSync(sandboxes)).toHaveLength(1);

		const result = await workspace.close();
		expect(setup.time_of('ada')).toBeGreaterThanOrEqual(0);
		expect(readdirSync(setup.owners)).toEqual([]);
		expect(result).toMatchObject({
			branch: 'agents/ada',
			kept: true,
			commits: 1,
		});
		expect(result.diffstat).toContain('a.txt');
		expect(result.diffstat).toContain('b.txt');
		expect(await git('show', 'agents/ada:a.txt')).toBe('a\n');
		expect(await git('show', 'agents/ada:b.txt')).toBe('b\n');
		expect(readdirSync(sandboxes)).toEqual([]);
		expect(existsSync(join(repo, 'a.txt'))).toBe(false);
		expect(await git('status', '--porcelain')).toBe('');
	},
);

sandbox_test(
	'only workspaces opened with Sandbox user files on receive a copy plan',
	async () => {
		const { base, repo, setup } = await sandbox_session();
		const path = join(base, '.agents', 'AGENTS.md');
		await mkdir(join(base, '.agents'));
		await writeFile(path, 'Personal instructions.');
		const settings = { sandbox_user_files: 'off' };

		const context = () => ({
			cwd: repo,
			home: base,
			files: [{ path, content: 'Personal instructions.' }],
			skills: [],
			warnings: [],
		});

		const places = agent_sandboxes(
			() => setup.places(),
			settings,
			context,
		);

		for (const choice of ['off', 'on']) {
			settings.sandbox_user_files = choice;
			const box = await places.open('offline-test', choice);

			try {
				const { place, tools } = box.ports;
				const copied = context_at(context, place!)().files[0].path;

				if (choice === 'off') {
					expect(copied).toBe('');
					expect(place!.copied?.size).toBe(0);
				} else {
					expect(copied).toBe(
						join(place!.root, '.svarness-user', 'AGENTS.md'),
					);
					expect(await tools!.read(copied, signal)).toContain(
						'Personal instructions.',
					);
				}
			} finally {
				await box.close();
			}
		}
	},
);

sandbox_test(
	'reload can recover a registered provider after hand-back failed, without a key',
	async () => {
		const {
			git,
			session,
			places: active,
			offline_test_entry,
		} = await sandbox_session();

		const workspace = await active.open('offline-test', 'cy');
		await workspace.ports.writer!.write(
			'cy.txt',
			null,
			'cy\n',
			signal,
		);
		await git('branch', 'agents/cy', 'main');
		await rejects(workspace.close(), /did not come back/);
		await git('branch', '-D', 'agents/cy');

		const reloaded = session('offline-test, broken');
		const places = reloaded.places();
		expect(places.providers()).toEqual([]);
		const providers = [offline_test_entry];
		reloaded.registered_providers = () => providers;
		expect(places.providers()).toEqual(['offline-test']);
		providers.push({
			...offline_test_entry,
			id: 'broken',
			label: 'Broken',
			load: async () => {
				throw new Error('Missing SDK');
			},
		});
		const { sandboxes, failed } = await reloaded.left_over();
		expect(failed).toEqual([
			{ label: 'Broken', error: 'Missing SDK' },
		]);
		expect(sandboxes).toMatchObject([
			{ provider: 'offline-test', agent: 'cy' },
		]);
		expect(await reloaded.remove(sandboxes)).toEqual({
			deleted: 1,
			branches: ['agents/cy'],
			kept: [],
		});
		expect(await git('show', 'agents/cy:cy.txt')).toBe('cy\n');
		expect((await reloaded.left_over()).sandboxes).toEqual([]);
	},
);
