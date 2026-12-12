// agent_spawn with a sandbox workspace, end to end with the offline
// provider: the repository goes in, the agent's tools run there and not on
// the parent's ports, and stopping it brings its changes back on a branch
// before the sandbox is deleted.
import type {
	ChatModel,
	CommandRunner,
	ReplyInput,
	WorkspaceWriter,
} from '@svarness/core';
import {
	other_owner,
	parse_sandbox_settings,
	save_sandbox_key,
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
import { SandboxSetup } from './setup.ts';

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

const config = {
	auth_path: join(base, 'config', 'auth.json'),
	cwd: repo,
	sandbox: () => parse_sandbox_settings(stored),
	providers: [{ ...offline_test_entry, key: { format: 'test' } }],
};

const setup = new SandboxSetup(config);

// The parent's own ports; an agent in a sandbox must not touch them.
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

// An agent's model that writes a file and runs a command, then replies.
function working() {
	const inputs: ReplyInput[] = [];
	const results: string[] = [];

	const model: ChatModel = {
		async reply(input) {
			inputs.push(input);
			results.push(
				(await input.on_change!({ path: 'a.txt', contents: 'a\n' }))
					.text,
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
	save_sandbox_key(setup.path, offline_test_entry.id, 'offline');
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
		sandboxes: setup.places(),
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
	// Its file change and its command ran in the sandbox.
	expect(agent_model.results[0]).toContain('a.txt');
	expect(agent_model.results[1]).toContain('Exit code 0');
	expect(git('branch', '--list', 'agents/*')).toBe('');

	const sandboxes = join(base, 'config', 'sandboxes');

	expect(readdirSync(sandboxes)).toHaveLength(1);
	// A live agent's sandbox is not left over.
	expect((await setup.left_over()).sandboxes).toEqual([]);

	// Time is counted from the open, and shown per agent.
	expect(setup.time_of('ada')).toBeGreaterThanOrEqual(0);
	expect(setup.time_of('nobody')).toBeUndefined();

	// A second spawn cannot overwrite and then release the first claim.
	const other = new SandboxSetup(config);
	const name = readdirSync(sandboxes)[0];

	await rejects(
		other.places().open('offline-test', 'ada'),
		/using sandbox/,
	);
	expect(other_owner(setup.owners, name, process.ppid)).toBe(
		process.pid,
	);
	// A stale clean-up selection cannot take the running sandbox either.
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
	).toContain(`using sandbox ${name}`);
	expect(other_owner(setup.owners, name, process.ppid)).toBe(
		process.pid,
	);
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
	// The checkout is untouched.
	expect(existsSync(join(repo, 'a.txt'))).toBe(false);
	expect(git('status', '--porcelain')).toBe('');
	team.dispose();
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
