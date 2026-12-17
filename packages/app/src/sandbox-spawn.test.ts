import type {
	ChatModel,
	CommandRunner,
	ReplyInput,
	WorkspaceWriter,
} from '@svarness/domain';
import {
	claim_owner,
	parse_sandbox_settings,
	SandboxSetup,
} from '@svarness/sandbox';
import { offline_test_entry } from '@svarness/sandbox/testing';
import { coordinator_tools, Team } from '@svarness/team';
import { until } from '@svarness/test-support';
import { rejects } from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, test } from 'vite-plus/test';
import { agent_sandboxes, context_at } from './box-agent.ts';
import { private_file } from './extensions/credentials.ts';
import { default_sandbox_user_files } from './settings/sandbox-fields.ts';

const base = await mkdtemp(join(tmpdir(), 'svarness-sandbox-spawn-'));
const repo = join(base, 'repo');
const signal = new AbortController().signal;

const git = (...args: string[]) =>
	execFileSync('git', args, { cwd: repo, encoding: 'utf8' });

const stored = {
	providers: 'offline-test',
	images: '',
	size: 'default',
	network: 'open',
	sites: '',
	limit: 'off',
	life: 'provider',
	probe: 'change',
};

const file = private_file(join(base, 'config', 'sandboxes.json'));

const setup = new SandboxSetup({
	file,
	cwd: repo,
	sandbox: () => parse_sandbox_settings(stored),
});

setup.registered_providers = () => [offline_test_entry];

const refused = () => {
	throw new Error('The parent’s port was used.');
};

const parent_writer: WorkspaceWriter = {
	resolve: refused,
	snapshot: refused,
	write: refused,
	remove: refused,
};

const parent_shell: CommandRunner = {
	cwd: repo,
	run: refused,
};

function working() {
	const inputs: ReplyInput[] = [];
	const results: string[] = [];

	const model: ChatModel = {
		async reply(input) {
			inputs.push(input);
			results.push(
				await input.on_change!({ path: 'a.txt', contents: 'a\n' }),
				(
					await input.on_command!({
						command: 'echo b > b.txt',
						timeout_seconds: 10,
					})
				).text,
			);
			input.on_event({ type: 'text', delta: 'done' });
		},
	};

	return { model, inputs, results };
}

beforeAll(async () => {
	await mkdir(repo);
	git('init', '-q', '-b', 'main');
	git('config', 'user.name', 'Test');
	git('config', 'user.email', 'test@example.com');
	git('config', 'commit.gpgsign', 'false');
	await writeFile(join(repo, 'README.md'), 'readme\n');
	git('add', '-A');
	git('commit', '-q', '-m', 'first');
});

afterAll(() => rm(base, { recursive: true, force: true }));

test('an agent spawned in a sandbox works there and comes back on a branch', async () => {
	const agent_model = working();

	const team = new Team({
		parent: {
			model: agent_model.model,
			writer: parent_writer,
			shell: parent_shell,
		},
		sandboxes: agent_sandboxes(
			setup.places(),
			{ sandbox_user_files: default_sandbox_user_files },
			refused,
		),
	});

	setup.live = () => team.live_sandboxes();

	const spawn = coordinator_tools(team).find(
		(tool) => tool.name === 'agent_spawn',
	)!;

	expect(spawn.parameters).toHaveProperty(
		'properties.workspace.enum',
		['here', 'offline-test'],
	);

	for (const fact of [
		'Sandbox providers an agent can run in: offline-test',
		'for untrusted code',
		'sandbox provider keys stay out',
		'Extension tools stay on the host',
		'Leave push or deploy steps on the host',
		'Its changes come back as branch agents/<name>',
	]) {
		expect(spawn.parameters).toHaveProperty(
			'properties.workspace.description',
			expect.stringContaining(fact),
		);
	}

	const started = await spawn.run(
		{ name: 'ada', task: 'write a and b', workspace: 'offline-test' },
		signal,
	);

	expect(started.text).toContain(
		'in a offline-test sandbox, for untrusted code or a network policy. Your keys never enter it. Changes come back on branch agents/ada when it is stopped',
	);
	const agent = team.agent('ada')!;

	await until(() => agent.status === 'idle');
	expect(agent_model.results[0]).toContain('a.txt');
	expect(agent_model.results[1]).toContain('Exit code 0');
	expect(git('branch', '--list', 'agents/*')).toBe('');

	const sandboxes = join(base, 'config', 'sandboxes');

	expect(readdirSync(sandboxes)).toHaveLength(1);
	expect((await setup.left_over()).sandboxes).toEqual([]);

	expect(setup.time_of('ada')).toBeGreaterThanOrEqual(0);
	expect(setup.time_of('nobody')).toBeUndefined();

	const other = new SandboxSetup({
		file,
		cwd: repo,
	});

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

	team.stop('ada');
	await agent.closed;

	expect(setup.time_of('ada')).toBeGreaterThanOrEqual(0);
	expect(readdirSync(setup.owners)).toEqual([]);
	expect(agent.workspace_error).toBeUndefined();
	expect(agent.result).toMatchObject({
		branch: 'agents/ada',
		kept: true,
		commits: 1,
	});
	expect(agent.result!.diffstat).toContain('a.txt');
	expect(agent.result!.diffstat).toContain('b.txt');
	expect(git('show', 'agents/ada:b.txt')).toBe('b\n');
	expect(readdirSync(sandboxes)).toEqual([]);
	expect(existsSync(join(repo, 'a.txt'))).toBe(false);
	expect(git('status', '--porcelain')).toBe('');
	team.dispose();
});

test('only workspaces opened with Sandbox user files on receive a copy plan', async () => {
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

	const places = agent_sandboxes(setup.places(), settings, context);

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
});

test('reload can recover a registered provider after hand-back failed, without a key', async () => {
	const workspace = await setup.places().open('offline-test', 'cy');
	await workspace.ports.writer.write('cy.txt', null, 'cy\n', signal);
	git('branch', 'agents/cy', 'main');
	await rejects(workspace.close(), /did not come back/);
	git('branch', '-D', 'agents/cy');

	const reloaded = new SandboxSetup({
		file,
		cwd: repo,
		sandbox: () =>
			parse_sandbox_settings({
				...stored,
				providers: 'offline-test, broken',
			}),
	});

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
	expect(failed).toEqual([{ label: 'Broken', error: 'Missing SDK' }]);
	expect(sandboxes).toMatchObject([
		{ provider: 'offline-test', agent: 'cy' },
	]);
	expect(await reloaded.remove(sandboxes)).toEqual({
		deleted: 1,
		branches: ['agents/cy'],
		kept: [],
	});
	expect(git('show', 'agents/cy:cy.txt')).toBe('cy\n');
	expect((await reloaded.left_over()).sandboxes).toEqual([]);
});

test('a provider that is not ready is refused, and none is offered without one', async () => {
	const team = new Team({
		parent: { model: working().model },
		sandboxes: setup.places(),
	});

	await rejects(
		team.open({ name: 'bo', task: 't', workspace: 'daytona' }),
		/No sandbox provider daytona is ready\. Ready: offline-test\./,
	);

	const bare = new Team({
		parent: { model: working().model },
	});

	const spawn = coordinator_tools(bare).find(
		(tool) => tool.name === 'agent_spawn',
	)!;

	expect(spawn.parameters).not.toHaveProperty('properties.workspace');
	team.dispose();
	bare.dispose();
});
