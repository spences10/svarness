import { rejects } from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
	afterAll,
	beforeAll,
	expect,
	test,
	vi,
} from 'vite-plus/test';
import {
	open_sandbox_workspace,
	recover_sandbox,
} from './agent-workspace.ts';
import { run_git } from './git.ts';
import { sandbox_name } from './setup/workspace.ts';
import { create_offline_test_provider } from './testing/offline-provider.ts';

const base = await mkdtemp(join(tmpdir(), 'svarness-agent-sandbox-'));
const repo = join(base, 'repo');
const folder = join(base, 'sandboxes');
const provider = create_offline_test_provider({ folder });
const signal = new AbortController().signal;

const owners = join(base, 'owners');

const open = (agent: string, at = provider) =>
	open_sandbox_workspace(repo, at, agent, { owners });

const recover = (agent: string, at = provider) =>
	recover_sandbox(
		repo,
		at,
		{ name: sandbox_name(repo, agent), agent },
		owners,
	);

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
	await run_git(repo, ['add', 'README.md']);
	await run_git(repo, ['commit', '-q', '-m', 'first']);
});

afterAll(() => rm(base, { recursive: true, force: true }));

test('host Git ignores an inherited index but uses an explicit one', async (ctx) => {
	ctx.onTestFinished(() => void vi.unstubAllEnvs());
	const env = { GIT_INDEX_FILE: join(base, 'empty-index') };
	vi.stubEnv('GIT_INDEX_FILE', env.GIT_INDEX_FILE);
	expect(await run_git(repo, ['ls-files'])).toBe('README.md\n');
	expect(await run_git(repo, ['ls-files'], { env })).toBe('');
});

test('host Git preserves cancellation instead of reporting a command failure', async () => {
	await rejects(
		run_git(repo, ['status'], { signal: AbortSignal.abort() }),
		{ name: 'AbortError' },
	);
});

test('an agent works in its sandbox, and its changes come back on a branch before it is deleted', async () => {
	const workspace = await open('ada');
	const { ports } = workspace;

	expect(workspace.branch).toBe('agents/ada');
	expect(workspace.intro).toContain(`sandbox at ${workspace.root}`);
	expect(workspace.intro).toContain(
		'Relative paths and commands start there',
	);
	expect(workspace.intro).toContain('when you are stopped');
	expect(workspace.intro).toContain(
		`one commit on ${workspace.branch}`,
	);
	expect(ports.sandbox).toBe(true);
	expect(await ports.tools.read('README.md', signal)).toContain(
		'readme',
	);

	const resolved = await ports.writer.resolve('src/new.ts', signal);

	expect(resolved).toEqual({ path: 'src/new.ts' });
	expect(
		await ports.writer.write(resolved.path, null, 'new\n', signal),
	).toBe('applied');

	const ran = await ports.shell.run('echo more >> README.md', {
		timeout_ms: 10_000,
		signal,
		on_output: () => {},
	});

	expect(ran.exit_code).toBe(0);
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

	// While the branch is taken, clean-up keeps it too.
	expect(await recover('cy')).toMatchObject({
		ok: false,
	});
	expect(existsSync(sandbox_folder('cy'))).toBe(true);

	await run_git(repo, ['branch', '-D', 'agents/cy']);

	expect(await recover('cy')).toEqual({
		ok: true,
		branch: 'agents/cy',
	});
	expect(await branch_file('agents/cy', 'cy.txt')).toBe('cy\n');
	expect(existsSync(sandbox_folder('cy'))).toBe(false);
});

const failed_delete = {
	...provider,
	async open(name: string) {
		const sandbox = await provider.open(name);

		return {
			...sandbox,
			destroy: async () => {
				throw new Error('delete failed');
			},
		};
	},
};

// Leave a real baseline, work and recovery ref, as after a failed hand-back.
async function leave_work(agent: string, at = provider) {
	const workspace = await open(agent, at);

	await writeFile(join(workspace.root, 'work.txt'), 'keep me\n');
	await run_git(repo, ['branch', workspace.branch, 'main']);
	await rejects(workspace.close(), /did not come back/);
	await run_git(repo, ['branch', '-D', workspace.branch]);

	return workspace.sandbox;
}

test('a failed deletion at one provider cannot skip hand-back at another', async () => {
	const other = {
		...create_offline_test_provider({ folder: join(base, 'other') }),
		id: 'other',
	};

	const first = await open('reuse', failed_delete);

	expect((await first.close()).note).toContain('delete failed');
	const name = await leave_work('reuse', other);

	expect(await refs()).toEqual(
		expect.arrayContaining([
			`refs/svarness/returned/offline-test/${name}`,
			`refs/svarness/sandboxes/other/${name}`,
		]),
	);
	expect(await recover('reuse', other)).toEqual({
		ok: true,
		branch: 'agents/reuse',
	});
	expect(await branch_file('agents/reuse', 'work.txt')).toBe(
		'keep me\n',
	);
	expect(await other.exists(name)).toBe(false);
	expect(await provider.exists(name)).toBe(true);
	expect(await recover('reuse')).toEqual({ ok: true });
	expect(await provider.exists(name)).toBe(false);
	expect((await refs()).some((ref) => ref.endsWith(name))).toBe(
		false,
	);
});

test('a deletion completed out of band cannot authorize deleting the next sandbox', async () => {
	const first = await open('again', failed_delete);

	expect((await first.close()).note).toContain('delete failed');
	await provider.remove(first.sandbox);
	await leave_work('again');
	expect(await recover('again')).toEqual({
		ok: true,
		branch: 'agents/again',
	});
	expect(await branch_file('agents/again', 'work.txt')).toBe(
		'keep me\n',
	);
});

test.each([
	['conflict', 'main', 'main'],
	['bad-base', 'main^{tree}', 'main'],
	['bad-return', 'main', 'main^{tree}'],
])(
	'ambiguous qualified records keep the sandbox and both refs: %s',
	async (agent, start, returned) => {
		const name = await leave_work(agent);
		const key = `offline-test/${name}`;

		// A tree exists but cannot resolve as a commit. A lookup failure must
		// not make the other record sufficient to authorize deletion.
		await run_git(repo, [
			'update-ref',
			`refs/svarness/sandboxes/${key}`,
			start,
		]);
		await run_git(repo, [
			'update-ref',
			`refs/svarness/returned/${key}`,
			returned,
		]);
		const before = await run_git(repo, ['show-ref']);
		const result = await recover(agent);

		expect(result.ok).toBe(false);

		if (agent === 'conflict')
			expect(result).toMatchObject({
				error: expect.stringContaining(
					'conflicting recovery records',
				),
			});
		expect(await run_git(repo, ['show-ref'])).toBe(before);
		expect(await provider.exists(name)).toBe(true);
		const kept = await provider.open(name);

		expect((await kept.shell('cat work.txt')).stdout).toBe(
			'keep me\n',
		);
	},
);

test.each(['sandboxes', 'returned'])(
	'an unqualified %s record never authorizes recovery or deletion',
	async (kind) => {
		const agent = `legacy-${kind}`;
		const name = await leave_work(agent);
		const legacy = `refs/svarness/${kind}/${name}`;

		await run_git(repo, ['update-ref', legacy, 'main']);
		await run_git(repo, [
			'update-ref',
			'-d',
			`refs/svarness/sandboxes/offline-test/${name}`,
		]);
		const before = await refs();

		expect(await recover(agent)).toMatchObject({
			ok: false,
			error: expect.stringContaining('does not name a provider'),
		});
		expect(await refs()).toEqual(before);
		expect(await provider.exists(name)).toBe(true);
		const kept = await provider.open(name);

		expect((await kept.shell('cat work.txt')).stdout).toBe(
			'keep me\n',
		);
	},
);

test('a sandbox with no record of its base is kept by clean-up', async () => {
	const name = sandbox_name(repo, 'dee');

	await provider.open(name);

	expect(await recover('dee')).toMatchObject({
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

	await rejects(open('dee', lagging), /still at offline-test/);

	const fay = await open('fay', lagging);

	await fay.close();
});

test('the agent is told what its image has, or that it was not probed', async () => {
	const probed = await open_sandbox_workspace(
		repo,
		provider,
		'imgone',
		{
			owners,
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
		{ owners, image: { name: 'node:20' } },
	);

	expect(unknown.notes.at(-1)).toContain('node:20 was not probed');
	await unknown.close();
});
