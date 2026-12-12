import {
	afterAll,
	beforeAll,
	describe,
	expect,
	test,
} from 'vite-plus/test';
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
import { commit_index } from './commits.ts';
import { create_offline_test_provider } from './testing/offline-provider.ts';
import { run_git } from './git.ts';
import { hand_back, return_changes } from './hand-back.ts';
import { hand_in, type HandIn } from './hand-in.ts';
import { create_sandbox_runner } from './runner.ts';
import { create_sandbox_tools } from './tools.ts';
import type { Sandbox } from './types.ts';

const env_text = 'KEY=in-the-repository\n';
const outside_text = 'outside the repository, never sent';
const base = await mkdtemp(join(tmpdir(), 'svarness-hand-in-'));
const repo = join(base, 'repo');
const outside = join(base, 'outside.txt');
const signal = new AbortController().signal;

// Longer than a tar header holds, and not ASCII.
const long_name = `deep/${'ü'.repeat(40)}/${'n'.repeat(90)}.md`;

async function write(path: string, text: string) {
	await mkdir(join(repo, path, '..'), { recursive: true });
	await writeFile(join(repo, path), text);
}

// Every file under `dir`, symlinks not followed, as path → contents.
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

const user_state = async () => ({
	status: await run_git(repo, ['status', '--porcelain=v1', '-z']),
	index: await readFile(join(repo, '.git', 'index')),
	head: await run_git(repo, ['rev-parse', 'HEAD']),
});

beforeAll(async () => {
	await mkdir(repo);
	await run_git(repo, ['init', '-q', '-b', 'main']);

	for (const [key, value] of [
		['user.name', 'Test'],
		['user.email', 'test@example.com'],
		['commit.gpgsign', 'false'],
		['core.hooksPath', '/dev/null'],
	])
		await run_git(repo, ['config', key, value]);

	await write('.gitignore', 'dist/\n');
	await write('README.md', 'readme\n');
	await write('src/app.ts', 'export {};\n');
	await write('src/old.ts', 'old\n');
	await write('was-file.txt', 'a file in HEAD\n');
	// Tracked dotfiles and keys go in like any other file.
	await write('config/.env', env_text);
	await write('keys/server.pem', 'pem\n');
	await run_git(repo, ['add', '-A']);
	await run_git(repo, ['commit', '-q', '-m', 'first']);

	// Uncommitted changes.
	await write('README.md', 'readme, edited\n');
	await write('notes.md', 'notes\n');
	await write(long_name, 'long\n');
	await rm(join(repo, 'src/old.ts'));
	await run_git(repo, ['add', 'notes.md']);
	// Untracked dotfiles, at the top and in a subfolder.
	await write('.env', env_text);
	await write('deep/er/.env.local', 'local\n');
	// Ignored.
	await write('dist/out.js', 'built\n');
	// Symlinks, to a file in the repository and to one outside it.
	await writeFile(outside, outside_text);
	await symlink('.env', join(repo, 'env-link'));
	await symlink(outside, join(repo, 'deep/outside-link'));
	// A second name for a file.
	await link(join(repo, '.env'), join(repo, 'twice.txt'));
	// A tracked path that is no longer a regular file.
	await rm(join(repo, 'was-file.txt'));
	execFileSync('mkfifo', [join(repo, 'was-file.txt')]);
});

afterAll(() => rm(base, { recursive: true, force: true }));

describe('hand-in', () => {
	let sandbox: Sandbox;
	let handed: HandIn;
	let before: Awaited<ReturnType<typeof user_state>>;

	beforeAll(async () => {
		before = await user_state();
		sandbox = await create_offline_test_provider({
			folder: join(base, 'sandboxes'),
		}).open('alpha');
		handed = await hand_in({ repo, sandbox, name: 'alpha', signal });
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
		// With the history sent, only what differs from HEAD is uploaded.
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

		// Git's objects are compressed: read them back.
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

		// What an agent's own `git commit` in the sandbox would use.
		const own = await sandbox.shell(
			'git commit -q --allow-empty -m x && git log -1 --format=%ae && git reset -q --hard HEAD^',
		);

		expect(own.stdout.trim()).toBe('test@example.com');
	});

	test('the base commits the uncommitted changes, a path that stayed left as in HEAD', async () => {
		expect(handed.base).not.toBe(before.head.trim());

		const tree = await run_git(repo, [
			'ls-tree',
			'-r',
			'-z',
			'--name-only',
			handed.base,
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
		expect(await user_state()).toEqual(before);
	});

	describe('hand-back', () => {
		test('a rejected patch leaves neither the temporary index nor its folder', async () => {
			let folder = '';

			await expect(
				commit_index(repo, handed.base, 'bad patch', async (env) => {
					folder = dirname(env.GIT_INDEX_FILE);
					expect((await lstat(env.GIT_INDEX_FILE)).isFile()).toBe(
						true,
					);
					await run_git(repo, ['apply', '--cached', '-'], {
						env,
						input: 'not a patch',
					});
				}),
			).rejects.toThrow('git apply failed');
			await expect(lstat(folder)).rejects.toMatchObject({
				code: 'ENOENT',
			});
			expect(await user_state()).toEqual(before);
		});

		test('a failed diff names the step, exit code and Git error', async () => {
			await expect(
				hand_back({
					repo,
					sandbox,
					hand_in: { ...handed, baseline: 'missing-ref' },
					name: 'alpha',
				}),
			).rejects.toThrow(
				/could not make the diff \(exit \d+\): .*missing-ref/,
			);
		});

		test('brings the agent changes back on agents/<name>', async () => {
			const tools = create_sandbox_tools(sandbox);
			const runner = create_sandbox_runner(sandbox);

			await tools.writer.write(
				'README.md',
				'readme, edited\n',
				'by agent\n',
				signal,
			);
			await tools.writer.write('src/new.ts', null, 'new\n', signal);
			await runner.run(
				'rm src/app.ts && printf "\\0\\1\\377" > bin.dat && mkdir -p dist && echo x > dist/ignored.js',
				{
					timeout_ms: 5000,
					signal,
					on_output: () => {},
				},
			);

			const back = await hand_back({
				repo,
				sandbox,
				hand_in: handed,
				name: 'alpha',
				signal,
			});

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
			).toBe(handed.base);
			expect(
				await run_git(repo, [
					'diff',
					'--name-status',
					handed.base,
					'agents/alpha',
				]),
			).toBe(
				'M\tREADME.md\nA\tbin.dat\nD\tsrc/app.ts\nA\tsrc/new.ts\n',
			);
			expect(
				await run_git(repo, ['show', 'agents/alpha:README.md']),
			).toBe('by agent\n');
			expect(
				await run_git(repo, ['rev-parse', 'agents/alpha:bin.dat']),
			).toBe(
				await run_git(repo, ['hash-object', '--stdin'], {
					input: Buffer.from([0, 1, 255]),
				}),
			);
			expect(await user_state()).toEqual(before);
		});

		test('a failed hand-back keeps the sandbox and says why', async () => {
			const result = await return_changes({
				repo,
				sandbox,
				hand_in: handed,
				name: 'alpha',
				signal,
			});

			expect(result.ok).toBe(false);
			expect(result.ok || result.error).toContain('agents/alpha');
			expect((await lstat(sandbox.root)).isDirectory()).toBe(true);
		});

		test('the sandbox is deleted once the branch exists', async () => {
			const result = await return_changes({
				repo,
				sandbox,
				hand_in: handed,
				name: 'beta',
				signal,
			});

			expect(result).toMatchObject({
				ok: true,
				branch: 'agents/beta',
				changed: true,
			});
			expect(await lstat(sandbox.root).catch(() => 'gone')).toBe(
				'gone',
			);
			expect(await user_state()).toEqual(before);
		});
	});
});

test('no changes: the branch is the base', async () => {
	const sandbox = await create_offline_test_provider({
		folder: join(base, 'shell'),
		transfer: 'shell',
	}).open('gamma');

	const handed = await hand_in({
		repo,
		sandbox,
		name: 'gamma',
		signal,
	});

	const back = await hand_back({
		repo,
		sandbox,
		hand_in: handed,
		name: 'gamma',
		signal,
	});

	expect(back).toEqual({
		branch: 'agents/gamma',
		commit: handed.base,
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
		// Uncommitted, so the sandbox makes a baseline commit of its own.
		await writeFile(join(bare, 'b.txt'), 'b\n');

		const sandbox = await create_offline_test_provider({
			folder: join(base, 'bare-sandboxes'),
		}).open('delta');

		const handed = await hand_in({
			repo: bare,
			sandbox,
			name: 'delta',
			signal,
		});

		expect(handed.note).toMatch(/svarness@localhost/);

		const baseline = await sandbox.shell(
			'git log -1 --format=%ae HEAD',
		);

		expect(baseline.stdout.trim()).toBe('svarness@localhost');
	} finally {
		process.env = saved;
	}
});
