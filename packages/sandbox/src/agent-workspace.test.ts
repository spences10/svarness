import { afterAll, beforeAll, expect, test } from 'vite-plus/test';
import { rejects } from 'node:assert/strict';
import {
	default_guardrails,
	shipped_policy,
	type LoadedPolicy,
} from '@svarness/local';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
	open_sandbox_workspace,
	recover_sandbox,
} from './agent-workspace.ts';
import { run_git } from './git.ts';
import { create_offline_test_provider } from './testing/offline-provider.ts';
import { sandbox_name } from './setup/workspace.ts';

const base = await mkdtemp(join(tmpdir(), 'svarness-agent-sandbox-'));
const repo = join(base, 'repo');
const folder = join(base, 'sandboxes');
const provider = create_offline_test_provider({ folder });
const signal = new AbortController().signal;

// The shipped policy, with one coding rule on commands.
const policy = (): LoadedPolicy => {
	const loaded = shipped_policy();

	if (loaded.error !== undefined) throw new Error(loaded.error);

	return {
		...loaded,
		policy: {
			...loaded.policy,
			rules: [
				{
					name: 'no-curl',
					target: 'command',
					pattern: '^curl',
					reason: 'no downloads',
					source: 'default',
				},
			],
		},
	};
};

const options = { guardrails: default_guardrails, policy };

const open = (agent: string) =>
	open_sandbox_workspace(repo, provider, agent, options);

const sandbox_folder = (agent: string) =>
	join(folder, sandbox_name(repo, agent));

const branch_file = (branch: string, path: string) =>
	run_git(repo, ['show', `${branch}:${path}`]);

const refs = async () =>
	(await run_git(repo, ['for-each-ref', '--format=%(refname)']))
		.split('\n')
		.filter(Boolean);

beforeAll(async () => {
	await mkdir(repo);
	await run_git(repo, ['init', '-q', '-b', 'main']);

	for (const [key, value] of [
		['user.name', 'Test'],
		['user.email', 'test@example.com'],
		['commit.gpgsign', 'false'],
	])
		await run_git(repo, ['config', key, value]);
	await writeFile(join(repo, 'README.md'), 'readme\n');
	await writeFile(join(repo, '.env'), 'TOKEN=never-leaves\n');
	await run_git(repo, ['add', 'README.md']);
	await run_git(repo, ['commit', '-q', '-m', 'first']);
});

afterAll(() => rm(base, { recursive: true, force: true }));

test('an agent works in its sandbox, and its changes come back on a branch before it is deleted', async () => {
	const workspace = await open('ada');
	const { ports } = workspace;

	expect(workspace.branch).toBe('agents/ada');
	expect(ports.sandbox).toBe(true);
	expect(workspace.notes[0]).toContain('1 of the repository');
	// The denylisted file stayed here.
	expect(existsSync(join(workspace.root, '.env'))).toBe(false);
	expect(await ports.tools.read('README.md', signal)).toContain(
		'readme',
	);

	const resolved = await ports.writer.resolve('src/new.ts', signal);

	expect(resolved.review).toBe(false);
	expect(
		await ports.writer.write(resolved.path, null, 'new\n', signal),
	).toBe('applied');

	const ran = await ports.shell.run('echo more >> README.md', {
		timeout_ms: 10_000,
		signal,
		on_output: () => {},
	});

	expect(ran.exit_code).toBe(0);
	expect(ports.shell.blocked?.('curl example.com')).toContain(
		'no downloads',
	);
	expect(
		(await ports.checker(['cat', 'src/new.ts'], signal)).output,
	).toBe('new\n');

	const result = await workspace.close();

	expect(result).toMatchObject({
		branch: 'agents/ada',
		kept: true,
		commits: 1,
	});
	expect(result.diffstat).toContain('src/new.ts');
	expect(result.diffstat).toContain('README.md');
	expect(await branch_file('agents/ada', 'src/new.ts')).toBe('new\n');
	expect(await branch_file('agents/ada', 'README.md')).toBe(
		'readme\nmore\n',
	);
	expect(existsSync(sandbox_folder('ada'))).toBe(false);
	expect(await refs()).toEqual([
		'refs/heads/agents/ada',
		'refs/heads/main',
	]);
	// Closing again returns the same result.
	expect(await workspace.close()).toBe(result);
});

test('an agent that changed nothing leaves no branch', async () => {
	const workspace = await open('bo');
	const result = await workspace.close();

	expect(result).toEqual({
		branch: 'agents/bo',
		kept: false,
		commits: 0,
		diffstat: '',
	});
	expect(await refs()).not.toContain('refs/heads/agents/bo');
	expect(existsSync(sandbox_folder('bo'))).toBe(false);
});

test('when the changes cannot come back the sandbox is kept, and clean-up brings them back later', async () => {
	const workspace = await open('cy');

	await workspace.ports.writer.write('cy.txt', null, 'cy\n', signal);
	// Something else takes the branch name meanwhile.
	await run_git(repo, ['branch', 'agents/cy', 'main']);

	await rejects(
		workspace.close(),
		/did not come back, so sandbox .*-cy at offline-test is kept/,
	);
	await workspace.close().catch(() => {});
	expect(existsSync(sandbox_folder('cy'))).toBe(true);

	const left = { name: sandbox_name(repo, 'cy'), agent: 'cy' };

	// While the branch is taken, clean-up keeps it too.
	expect(await recover_sandbox(repo, provider, left)).toMatchObject({
		ok: false,
	});
	expect(existsSync(sandbox_folder('cy'))).toBe(true);

	await run_git(repo, ['branch', '-D', 'agents/cy']);

	expect(await recover_sandbox(repo, provider, left)).toEqual({
		ok: true,
		branch: 'agents/cy',
	});
	expect(await branch_file('agents/cy', 'cy.txt')).toBe('cy\n');
	expect(existsSync(sandbox_folder('cy'))).toBe(false);
});

test('a sandbox with no record of its base is kept by clean-up', async () => {
	const name = sandbox_name(repo, 'dee');

	await provider.open(name);

	expect(
		await recover_sandbox(repo, provider, { name, agent: 'dee' }),
	).toMatchObject({
		ok: false,
		error: expect.stringContaining('no record'),
	});
	expect(existsSync(sandbox_folder('dee'))).toBe(true);
});

test('no sandbox opens when the branch exists or an earlier one is left', async () => {
	await run_git(repo, ['branch', 'agents/eve', 'main']);
	await rejects(open('eve'), /The branch agents\/eve already exists/);
	await rejects(
		open('dee'),
		/still at offline-test\. \/sandbox clean brings its changes back/,
	);
	expect(existsSync(sandbox_folder('eve'))).toBe(false);
});

test('a name is left or free by the sandbox itself, not by a lagging list', async () => {
	// A list that shows a deleted sandbox and misses a new one.
	const lagging = {
		...provider,
		list: async () => [{ name: sandbox_name(repo, 'fay') }],
		exists: async (name: string) =>
			name === sandbox_name(repo, 'dee'),
	};

	await rejects(
		open_sandbox_workspace(repo, lagging, 'dee', options),
		/still at offline-test/,
	);

	const fay = await open_sandbox_workspace(
		repo,
		lagging,
		'fay',
		options,
	);

	await fay.close();
});

test('the agent is told what its image has, or that it was not probed', async () => {
	const probed = await open_sandbox_workspace(
		repo,
		provider,
		'imgone',
		{
			...options,
			image: {
				name: 'node:22',
				contents: 'Debian. Tools: git, tar.',
			},
		},
	);

	expect(probed.notes.at(-1)).toBe(
		"The sandbox's image node:22 has: Debian. Tools: git, tar. Anything not listed there may be missing.",
	);
	await probed.close();

	const unknown = await open_sandbox_workspace(
		repo,
		provider,
		'imgtwo',
		{
			...options,
			image: { name: 'node:20' },
		},
	);

	expect(unknown.notes.at(-1)).toContain('node:20 was not probed');
	await unknown.close();
});
