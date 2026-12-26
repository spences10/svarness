import { execFileSync } from 'node:child_process';
import {
	link,
	lstat,
	mkdir,
	mkdtemp,
	readdir,
	readFile,
	readlink,
	rm,
	symlink,
	writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import {
	afterAll,
	beforeAll,
	describe,
	expect,
	test,
	vi,
} from 'vite-plus/test';
import type { Sandbox } from '../contracts.ts';
import { commit_index } from '../git.ts';
import { create_offline_test_provider } from '../testing/offline-provider.ts';
import {
	git_helpers,
	init_repo,
	put,
	run_git,
} from '../testing/repo.ts';
import { write_sandbox_file } from '../transfer.ts';
import { hand_back, return_changes } from './back.ts';
import { hand_in, type HandIn } from './in.ts';

const env_text = 'KEY=in-the-repository\n';
const outside_text = 'outside the repository, never sent';
const base = await mkdtemp(join(tmpdir(), 'svarness-hand-in-'));
const outside = join(base, 'outside.txt');
const signal = new AbortController().signal;

const long_name = `deep/${'ü'.repeat(40)}/${'n'.repeat(90)}.md`;

async function walk(
	dir: string,
	prefix = '',
): Promise<Map<string, string>> {
	const found = new Map<string, string>();

	for (const name of await readdir(join(dir, prefix))) {
		const path = prefix ? `${prefix}/${name}` : name;
		const info = await lstat(join(dir, path));

		if (info.isSymbolicLink())
			found.set(path, `-> ${await readlink(join(dir, path))}`);
		else if (info.isDirectory())
			for (const [key, value] of await walk(dir, path))
				found.set(key, value);
		else found.set(path, await readFile(join(dir, path), 'utf8'));
	}

	return found;
}

const user_state = async (repo: string) => ({
	status: await run_git(repo, ['status', '--porcelain=v1', '-z']),
	index: await readFile(join(repo, '.git', 'index')),
	head: await run_git(repo, ['rev-parse', 'HEAD']),
});

beforeAll(() => writeFile(outside, outside_text));

afterAll(() => rm(base, { recursive: true, force: true }));

async function checkout() {
	const repo = await mkdtemp(join(base, 'repo-'));
	const write = (path: string, text: string) => put(repo, path, text);
	await init_repo(repo);

	await write('.gitignore', 'dist/\n');
	await write('README.md', 'readme\n');
	await write('src/app.ts', 'export {};\n');
	await write('src/old.ts', 'old\n');
	await write('was-file.txt', 'a file in HEAD\n');
	await write('config/.env', env_text);
	await write('keys/server.pem', 'pem\n');
	await run_git(repo, ['add', '-A']);
	await run_git(repo, ['commit', '-q', '-m', 'first']);

	await write('README.md', 'readme, edited\n');
	await write('notes.md', 'notes\n');
	await write(long_name, 'long\n');
	await rm(join(repo, 'src/old.ts'));
	await run_git(repo, ['add', 'notes.md']);
	await write('.env', env_text);
	await write('deep/er/.env.local', 'local\n');
	await write('dist/out.js', 'built\n');
	await symlink('.env', join(repo, 'env-link'));
	await symlink(outside, join(repo, 'deep/outside-link'));
	await link(join(repo, '.env'), join(repo, 'twice.txt'));
	await rm(join(repo, 'was-file.txt'));
	execFileSync('mkfifo', [join(repo, 'was-file.txt')]);

	return repo;
}

async function handoff(
	repo: string,
	name: string,
	transfer: 'api' | 'shell' = 'api',
	helpers = git_helpers,
) {
	const sandbox = await create_offline_test_provider({
		folder: await mkdtemp(join(base, 'sandboxes-')),
		transfer,
	}).open(name);

	const input = { repo, sandbox, name, signal, helpers };

	return { ...input, hand_in: await hand_in(input) };
}

describe('hand-in', () => {
	let repo: string;
	let sandbox: Sandbox;
	let handed: HandIn;
	let before: Awaited<ReturnType<typeof user_state>>;

	beforeAll(async () => {
		repo = await checkout();
		before = await user_state(repo);
		({ sandbox, hand_in: handed } = await handoff(repo, 'alpha'));
	});

	test('uploads tracked and untracked files with uncommitted changes', async () => {
		const files = await walk(sandbox.root);

		files.delete('.git');

		for (const key of files.keys())
			if (key.startsWith('.git/')) files.delete(key);

		expect(Object.fromEntries(files)).toEqual({
			'.env': env_text,
			'.gitignore': 'dist/\n',
			'README.md': 'readme, edited\n',
			'config/.env': env_text,
			'deep/er/.env.local': 'local\n',
			'keys/server.pem': 'pem\n',
			'notes.md': 'notes\n',
			[long_name]: 'long\n',
			'src/app.ts': 'export {};\n',
			'twice.txt': env_text,
			'was-file.txt': 'a file in HEAD\n',
			'env-link': '-> .env',
			'deep/outside-link': `-> ${outside}`,
		});
		expect(handed.history.sent).toBe(true);
		expect(handed.files).toBe(8);
	});

	test('a symlink goes in as a symlink: what it points at outside the repository stays', async () => {
		const everything = await walk(join(sandbox.root, '..'));

		for (const [path, text] of everything)
			expect({ path, sent: text.includes(outside_text) }).toEqual({
				path,
				sent: false,
			});

		const objects = await sandbox.shell(
			'git cat-file --batch-all-objects --batch',
		);

		expect(objects.stdout).toContain('readme, edited');
		expect(objects.stdout).not.toContain(outside_text);
	});

	test('says what stayed behind and why', () => {
		expect(handed.skipped).toEqual([
			{ path: 'was-file.txt', reason: 'not a file' },
		]);
	});

	test('the sandbox commits what arrived as its baseline', async () => {
		const result = await sandbox.shell('git status --porcelain');

		expect(result.stdout).toBe('');
		expect(handed.baseline).toMatch(/^[0-9a-f]{40}$/);
	});

	test('commits in the sandbox are by the user, and only name and email go in', async () => {
		const config = await sandbox.shell(
			'git config --local --list | grep -E "^user\\." | sort',
		);

		expect(config.stdout).toBe(
			'user.email=test@example.com\nuser.name=Test\n',
		);

		const baseline = await sandbox.shell(
			'git log -1 --format="%an <%ae> / %cn <%ce>" HEAD',
		);

		expect(baseline.stdout.trim()).toBe(
			'Test <test@example.com> / Test <test@example.com>',
		);

		const { sandbox: agent } = await handoff(repo, 'identity');

		const own = await agent.shell(
			'git commit -q --allow-empty -m x && git log -1 --format=%ae',
		);

		expect(own.stdout.trim()).toBe('test@example.com');
	});

	test('the private snapshot records uncommitted changes and retains skipped paths from HEAD', async () => {
		expect(handed.snapshot).not.toBe(before.head.trim());

		const tree = await run_git(repo, [
			'ls-tree',
			'-r',
			'-z',
			'--name-only',
			handed.snapshot,
		]);

		expect(tree.split('\0').filter(Boolean).sort()).toEqual(
			[
				'.env',
				'.gitignore',
				'README.md',
				'config/.env',
				'deep/er/.env.local',
				'deep/outside-link',
				'env-link',
				'keys/server.pem',
				'notes.md',
				'src/app.ts',
				'twice.txt',
				'was-file.txt',
				long_name,
			].sort(),
		);
	});

	test('leaves the user checkout and index alone', async () => {
		expect(await user_state(repo)).toEqual(before);
	});
});

describe('hand-back', () => {
	test('a rejected patch removes the temporary index and its folder', async () => {
		const repo = await checkout();
		const before = await user_state(repo);
		let folder = '';

		await expect(
			commit_index(
				{ cwd: repo, process_env: git_helpers.process_env },
				{ parent: before.head.trim() },
				'bad patch',
				[],
				async (env) => {
					folder = dirname(env.GIT_INDEX_FILE);
					expect((await lstat(env.GIT_INDEX_FILE)).isFile()).toBe(
						true,
					);
					await run_git(repo, ['apply', '--cached', '-'], {
						env,
						input: 'not a patch',
					});
				},
			),
		).rejects.toThrow('git apply failed');
		await expect(lstat(folder)).rejects.toMatchObject({
			code: 'ENOENT',
		});
		expect(await user_state(repo)).toEqual(before);
	});

	test('a failed diff identifies the step, exit code and Git error', async () => {
		const input = await handoff(await checkout(), 'alpha');
		await expect(
			hand_back({
				...input,
				hand_in: { ...input.hand_in, baseline: 'missing-ref' },
			}),
		).rejects.toThrow(
			/could not make the diff \(exit \d+\): .*missing-ref/,
		);
	});

	test('brings the agent changes back on agents/<name>', async () => {
		const repo = await checkout();
		const before = await user_state(repo);
		const input = await handoff(repo, 'alpha');
		const { sandbox } = input;

		const readme = await sandbox.read_file('README.md', 1024, signal);

		expect(Buffer.from(readme.content).toString()).toBe(
			'readme, edited\n',
		);

		await write_sandbox_file(
			sandbox,
			'config/.env',
			Buffer.from('by agent\n'),
			signal,
		);
		await write_sandbox_file(
			sandbox,
			'src/new.ts',
			Buffer.from('new\n'),
			signal,
		);

		const result = await sandbox.shell(
			'rm src/app.ts && printf "\\0\\1\\377" > bin.dat && mkdir -p dist && echo x > dist/ignored.js',
			{ timeout_ms: 5000, signal },
		);

		expect(result.exit_code).toBe(0);

		const other = await checkout();
		const other_before = await user_state(other);
		const dir = join(other, '.git');
		vi.stubEnv('GIT_DIR', dir);
		vi.stubEnv('GIT_COMMON_DIR', dir);
		vi.stubEnv('GIT_WORK_TREE', other);
		vi.stubEnv('GIT_INDEX_FILE', join(dir, 'index'));

		const back = await hand_back(input).finally(() =>
			vi.unstubAllEnvs(),
		);

		expect(await user_state(other)).toEqual(other_before);
		expect(
			await run_git(other, ['branch', '--list', 'agents/*']),
		).toBe('');
		expect(back.branch).toBe('agents/alpha');
		expect(back.changed).toBe(true);
		expect(
			(
				await run_git(repo, [
					'log',
					'-1',
					'--format=%an <%ae> / %cn <%ce>',
					'agents/alpha',
				])
			).trim(),
		).toBe('Test <test@example.com> / Test <test@example.com>');
		expect(
			(await run_git(repo, ['rev-parse', 'agents/alpha^'])).trim(),
		).toBe(before.head.trim());
		expect(
			await run_git(repo, [
				'diff',
				'--name-status',
				'HEAD',
				'agents/alpha',
			]),
		).toBe(
			'A\tbin.dat\nM\tconfig/.env\nD\tsrc/app.ts\nA\tsrc/new.ts\n',
		);
		expect(
			await run_git(repo, ['show', 'agents/alpha:README.md']),
		).toBe('readme\n');
		expect(
			await run_git(repo, ['show', 'agents/alpha:config/.env']),
		).toBe('by agent\n');
		expect(
			execFileSync('git', ['show', 'agents/alpha:bin.dat'], {
				cwd: repo,
			}),
		).toEqual(Buffer.from([0, 1, 255]));
		expect(await user_state(repo)).toEqual(before);
	});

	test('overlapping edits keep the work in the sandbox without creating a branch', async () => {
		const repo = await checkout();
		const before = await user_state(repo);
		const input = await handoff(repo, 'overlap');
		await put(input.sandbox.root, 'README.md', 'by agent\n');

		expect(await return_changes(input)).toMatchObject({
			ok: false,
			error: expect.stringContaining('README.md'),
		});
		expect(
			await run_git(repo, ['branch', '--list', 'agents/*']),
		).toBe('');
		expect(
			await readFile(join(input.sandbox.root, 'README.md'), 'utf8'),
		).toBe('by agent\n');
		expect(await user_state(repo)).toEqual(before);
	});

	test('a failed hand-back keeps the sandbox and says why', async () => {
		const repo = await checkout();
		const input = await handoff(repo, 'alpha');
		await put(input.sandbox.root, 'work.txt', 'keep me\n');
		await run_git(repo, ['branch', 'agents/alpha']);
		const head = await run_git(repo, ['rev-parse', 'HEAD']);

		const result = await return_changes(input);
		expect(result).toMatchObject({
			ok: false,
			error: expect.stringContaining('agents/alpha'),
		});
		expect(await run_git(repo, ['rev-parse', 'agents/alpha'])).toBe(
			head,
		);
		expect(
			await readFile(join(input.sandbox.root, 'work.txt'), 'utf8'),
		).toBe('keep me\n');
	});

	test('the sandbox is deleted once the branch exists', async () => {
		const repo = await checkout();
		const before = await user_state(repo);
		const input = await handoff(repo, 'beta');
		await put(input.sandbox.root, 'work.txt', 'returned\n');

		const result = await return_changes(input);
		expect(result).toMatchObject({
			ok: true,
			branch: 'agents/beta',
			changed: true,
		});
		expect(
			await run_git(repo, ['show', 'agents/beta:work.txt']),
		).toBe('returned\n');
		await expect(lstat(input.sandbox.root)).rejects.toMatchObject({
			code: 'ENOENT',
		});
		expect(await user_state(repo)).toEqual(before);
	});
});

test('no changes: the branch points to the original HEAD', async () => {
	const input = await handoff(await checkout(), 'gamma', 'shell');
	const back = await hand_back(input);

	expect(back).toEqual({
		branch: 'agents/gamma',
		commit: (await run_git(input.repo, ['rev-parse', 'HEAD'])).trim(),
		changed: false,
	});
});

test('without a git identity the placeholder is used, and the hand-in says so', async () => {
	const saved = { ...process.env };
	const bare = join(base, 'bare');

	process.env.GIT_CONFIG_GLOBAL = '/dev/null';
	process.env.GIT_CONFIG_NOSYSTEM = '1';

	try {
		await mkdir(bare);
		await run_git(bare, ['init', '-q', '-b', 'main']);
		await writeFile(join(bare, 'a.txt'), 'a\n');
		await run_git(bare, ['add', '-A']);
		await run_git(bare, [
			'-c',
			'user.name=Setup',
			'-c',
			'user.email=setup@example.com',
			'commit',
			'-q',
			'-m',
			'first',
		]);
		await writeFile(join(bare, 'b.txt'), 'b\n');

		const input = await handoff(bare, 'delta', 'api', {
			...git_helpers,
			git_identity: async () => ({
				name: 'svarness',
				email: 'svarness@localhost',
				args: [
					'-c',
					'user.name=svarness',
					'-c',
					'user.email=svarness@localhost',
				],
				note: 'Using svarness@localhost',
			}),
		});

		const { sandbox, hand_in: handed } = input;

		expect(handed.note).toMatch(/svarness@localhost/);

		const baseline = await sandbox.shell(
			'git log -1 --format=%ae HEAD',
		);

		expect(baseline.stdout.trim()).toBe('svarness@localhost');

		await put(sandbox.root, 'agent.txt', 'returned\n');
		const back = await hand_back(input);
		expect(
			await run_git(bare, ['log', '-2', '--format=%ae', back.commit]),
		).toBe('svarness@localhost\nsetup@example.com\n');
	} finally {
		process.env = saved;
	}
});
