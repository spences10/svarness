import {
	afterAll,
	beforeAll,
	describe,
	expect,
	test,
} from 'vite-plus/test';
import { randomBytes } from 'node:crypto';
import {
	chmod,
	mkdir,
	mkdtemp,
	rm,
	symlink,
	writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { run_git } from './git.ts';
import { hand_back } from './hand-back.ts';
import { hand_in } from './hand-in.ts';
import { create_offline_test_provider } from './testing/offline-provider.ts';
import type { Sandbox } from './types.ts';

const base = await mkdtemp(join(tmpdir(), 'svarness-history-'));
let count = 0;

afterAll(() => rm(base, { recursive: true, force: true }));

async function git(repo: string, ...args: string[]) {
	return (await run_git(repo, args)).trim();
}

async function put(
	repo: string,
	path: string,
	text: string | Buffer,
) {
	await mkdir(dirname(join(repo, path)), { recursive: true });
	await writeFile(join(repo, path), text);
}

async function commit(repo: string, message: string, who = 'Test') {
	await git(repo, 'add', '-A');
	await git(
		repo,
		'-c',
		`user.name=${who}`,
		'-c',
		`user.email=${who.toLowerCase()}@example.com`,
		'commit',
		'-q',
		'-m',
		message,
	);
}

async function new_repo(branch = 'main') {
	const repo = join(base, `repo-${count++}`);

	await mkdir(repo);
	await git(repo, 'init', '-q', '-b', branch);

	for (const [key, value] of [
		['user.name', 'Test'],
		['user.email', 'test@example.com'],
		['commit.gpgsign', 'false'],
		['core.hooksPath', '/dev/null'],
	])
		await git(repo, 'config', key, value);

	return repo;
}

// main: two commits by two people; branch work: one more on top.
async function repo_with_history() {
	const repo = await new_repo();

	await put(repo, 'a.txt', 'one\ntwo\n');
	await put(repo, 'gone.txt', 'gone\n');
	await commit(repo, 'first', 'Alice');
	await put(repo, 'a.txt', 'one\ntwo\nthree\n');
	await commit(repo, 'second', 'Bob');
	await git(repo, 'switch', '-q', '-c', 'work');
	await put(repo, 'b.txt', 'b\n');
	await commit(repo, 'third', 'Carol');

	return repo;
}

async function open(transfer: 'api' | 'shell') {
	return create_offline_test_provider({
		folder: join(base, `sandboxes-${count++}`),
		transfer,
	}).open('agent');
}

const sh = async (sandbox: Sandbox, command: string) =>
	(await sandbox.shell(command)).stdout.trim();

describe.each(['api', 'shell'] as const)(
	'history goes in over %s transfer',
	(transfer) => {
		let repo: string;
		let sandbox: Sandbox;
		let handed: Awaited<ReturnType<typeof hand_in>>;

		beforeAll(async () => {
			repo = await repo_with_history();
			await put(repo, 'a.txt', 'one\ntwo\nthree\nuncommitted\n');
			await put(repo, 'new.txt', 'new\n');
			await rm(join(repo, 'gone.txt'));
			sandbox = await open(transfer);
			handed = await hand_in({ repo, sandbox, name: 'agent' });
		});

		test('git log has the host commits', async () => {
			expect(await sh(sandbox, 'git log --format=%s')).toBe(
				'svarness baseline\nthird\nsecond\nfirst',
			);
			expect(handed.history.sent).toBe(true);
			expect(await sh(sandbox, 'git branch --show-current')).toBe(
				'work',
			);
			expect(await sh(sandbox, 'git rev-parse HEAD~1')).toBe(
				await git(repo, 'rev-parse', 'HEAD'),
			);
		});

		test('git blame names the real commits', async () => {
			expect(
				await sh(
					sandbox,
					'git blame --line-porcelain a.txt | grep "^author "',
				),
			).toBe('author Alice\nauthor Alice\nauthor Bob\nauthor Test');
		});

		test('git diff main...HEAD works', async () => {
			expect(
				await sh(sandbox, 'git diff --name-only main...HEAD'),
			).toBe('a.txt\nb.txt\ngone.txt\nnew.txt');
			expect(await sh(sandbox, 'git rev-parse main')).toBe(
				await git(repo, 'rev-parse', 'main'),
			);
		});

		test('uncommitted changes are the baseline, a child of HEAD', async () => {
			expect(await sh(sandbox, 'git status --porcelain')).toBe('');
			expect(handed.baseline).toBe(
				await sh(sandbox, 'git rev-parse HEAD'),
			);
			expect(await sh(sandbox, 'cat a.txt new.txt')).toBe(
				'one\ntwo\nthree\nuncommitted\nnew',
			);
			expect(
				await sh(sandbox, 'test -e gone.txt && echo there'),
			).toBe('');
			expect(await sh(sandbox, 'git rev-parse HEAD^')).toBe(
				await git(repo, 'rev-parse', 'work'),
			);
		});

		test('no bundle, temporary ref or remote is left in the sandbox', async () => {
			expect(
				await sh(sandbox, 'git for-each-ref --format=%\\(refname\\)'),
			).toBe(
				'refs/heads/main\nrefs/heads/work\nrefs/svarness/baseline',
			);
			expect(await sh(sandbox, 'git remote')).toBe('');
			expect(
				await sh(sandbox, 'ls .git | grep -c svarness; true'),
			).toBe('0');
		});

		test('commits there are by the user', async () => {
			expect(
				await sh(sandbox, 'git log -1 --format=%an,%ae HEAD'),
			).toBe('Test,test@example.com');
		});

		test('says what the agent has', () => {
			expect(handed.history.note).toContain(
				'git history: 3 commits (all that were sent, commits only on the default branch included)',
			);
			expect(handed.history.note).toContain(
				'on branch work, and the default branch main, so git diff main...HEAD works',
			);
			expect(handed.history.note).toContain(
				'There is no remote: you cannot push or fetch.',
			);
			expect(handed.history.note).toContain(
				'Stay on the branch you start on',
			);
		});

		test('hand-back returns exactly the agent changes', async () => {
			await put(sandbox.root, 'agent.txt', 'agent\n');
			await rm(join(sandbox.root, 'new.txt'));

			const back = await hand_back({
				repo,
				sandbox,
				hand_in: handed,
				name: 'agent',
			});

			expect(back.changed).toBe(true);
			expect(
				await git(
					repo,
					'diff',
					'--name-status',
					handed.base,
					back.commit,
				),
			).toBe('A\tagent.txt\nD\tnew.txt');
		});
	},
);

describe('history is withheld', () => {
	test('when a denylisted path ever existed in it, with the note', async () => {
		const repo = await repo_with_history();

		await put(repo, 'config/.env', 'KEY=sk-never-in-the-box\n');
		await commit(repo, 'oops');
		await git(repo, 'rm', '-q', '-r', 'config');
		await commit(repo, 'removed it');
		const sandbox = await open('api');
		const handed = await hand_in({ repo, sandbox, name: 'agent' });

		expect(handed.history.sent).toBe(false);
		expect(handed.history.note).toContain(
			'git history was not sent: 1 path that ever existed in it matches the secrets denylist',
		);
		expect(await sh(sandbox, 'git log --format=%s')).toBe(
			'svarness baseline',
		);

		const objects = await sandbox.shell(
			'git cat-file --batch-all-objects --batch',
		);

		expect(objects.stdout).not.toContain('sk-never-in-the-box');
	});

	test('when the bundle is over the cap', async () => {
		const repo = await repo_with_history();

		// Random bytes do not compress: over the 4 MiB shell-only cap.
		await put(repo, 'big.bin', randomBytes(5 * 1024 * 1024));
		await commit(repo, 'big');
		const sandbox = await open('shell');
		const handed = await hand_in({ repo, sandbox, name: 'agent' });

		expect(handed.history.sent).toBe(false);
		expect(handed.history.note).toMatch(
			/not sent: its history is 5\.\d MB as a bundle, over the 4 MB limit/,
		);
		expect(await sh(sandbox, 'git log --format=%s')).toBe(
			'svarness baseline',
		);
		expect(await sh(sandbox, 'ls big.bin')).toBe('big.bin');
	}, 60_000);

	test('when the host clone is shallow', async () => {
		const origin = await repo_with_history();
		const repo = join(base, `shallow-${count++}`);

		await run_git(base, [
			'clone',
			'-q',
			'--depth',
			'1',
			`file://${origin}`,
			repo,
		]);
		await git(repo, 'config', 'user.name', 'Test');
		await git(repo, 'config', 'user.email', 't@example.com');
		const sandbox = await open('api');
		const handed = await hand_in({ repo, sandbox, name: 'agent' });

		expect(handed.history.note).toContain('shallow clone');
		expect(await sh(sandbox, 'git log --format=%s | wc -l')).toBe(
			'1',
		);
	});
});

describe('edge cases', () => {
	test('a detached HEAD', async () => {
		const repo = await repo_with_history();

		await git(repo, 'checkout', '-q', '--detach', 'HEAD~1');
		const sandbox = await open('api');
		const handed = await hand_in({ repo, sandbox, name: 'agent' });

		expect(handed.history.note).toContain('a detached HEAD');
		expect(await sh(sandbox, 'git branch --show-current')).toBe('');
		expect(await sh(sandbox, 'git log --format=%s')).toBe(
			'second\nfirst',
		);
		expect(await sh(sandbox, 'git diff --stat main...HEAD')).toBe('');
	});

	test('the branch is the default branch', async () => {
		const repo = await repo_with_history();

		await git(repo, 'switch', '-q', 'main');
		const sandbox = await open('api');
		const handed = await hand_in({ repo, sandbox, name: 'agent' });

		expect(handed.history.note).toContain('on branch main.');
		expect(handed.history.note).not.toContain('default branch');
		expect(await sh(sandbox, 'git log --format=%s')).toBe(
			'second\nfirst',
		);
		expect(await sh(sandbox, 'git branch')).toBe('* main');
	});

	test('no default branch on this machine', async () => {
		const repo = await new_repo('feature');

		await put(repo, 'a.txt', 'a\n');
		await commit(repo, 'only');
		const sandbox = await open('api');
		const handed = await hand_in({ repo, sandbox, name: 'agent' });

		expect(handed.history.sent).toBe(true);
		expect(handed.history.note).not.toContain('default branch');
		expect(await sh(sandbox, 'git log --format=%s')).toBe('only');
	});

	test('the default branch only as origin/main', async () => {
		const repo = await repo_with_history();

		await git(repo, 'update-ref', 'refs/remotes/origin/main', 'main');
		await git(repo, 'branch', '-q', '-D', 'main');
		const sandbox = await open('api');
		const handed = await hand_in({ repo, sandbox, name: 'agent' });

		expect(handed.history.note).toContain('default branch main');
		expect(
			await sh(sandbox, 'git diff --name-only main...HEAD'),
		).toBe('b.txt');
	});

	test('a repository with no commits says so', async () => {
		const repo = await new_repo();
		const sandbox = await open('api');

		await expect(
			hand_in({ repo, sandbox, name: 'agent' }),
		).rejects.toThrow(/no commits yet/);
	});

	test('submodules and LFS rules are named in the note', async () => {
		const repo = await new_repo();
		const sub = await new_repo();

		await put(sub, 's.txt', 's\n');
		await commit(sub, 'sub');
		await put(
			repo,
			'.gitattributes',
			'*.bin filter=lfs diff=lfs merge=lfs -text\n',
		);
		await put(repo, 'a.txt', 'a\n');
		await commit(repo, 'first');
		await git(
			repo,
			'-c',
			'protocol.file.allow=always',
			'submodule',
			'add',
			'-q',
			sub,
			'vendor/sub',
		);
		await commit(repo, 'submodule');
		const sandbox = await open('api');
		const handed = await hand_in({ repo, sandbox, name: 'agent' });

		expect(handed.history.sent).toBe(true);
		expect(handed.history.note).toContain('has submodules');
		expect(handed.history.note).toContain('uses Git LFS');
		expect(await sh(sandbox, 'git log --format=%s')).toBe(
			'submodule\nfirst',
		);
		expect(await sh(sandbox, 'git status --porcelain')).toBe('');
	});

	test('a file deleted from a folder of the checkout is gone in the sandbox', async () => {
		const repo = await repo_with_history();

		await put(repo, 'dir/x.txt', 'x\n');
		await commit(repo, 'dir');
		await rm(join(repo, 'dir'), { recursive: true });
		const sandbox = await open('api');

		await hand_in({ repo, sandbox, name: 'agent' });
		expect(await sh(sandbox, 'test -e dir/x.txt && echo there')).toBe(
			'',
		);
	});
});

describe.each(['api', 'shell'] as const)(
	'what goes up is what differs from HEAD, over %s transfer',
	(transfer) => {
		test('a clean host sends no files and the baseline is HEAD', async () => {
			const repo = await repo_with_history();
			const sandbox = await open(transfer);
			const handed = await hand_in({ repo, sandbox, name: 'agent' });

			expect(handed.files).toBe(0);
			expect(handed.baseline).toBe(
				await git(repo, 'rev-parse', 'HEAD'),
			);
			expect(handed.base).toBe(handed.baseline);
			expect(await sh(sandbox, 'git status --porcelain')).toBe('');
		});

		test('a file that became a folder', async () => {
			const repo = await repo_with_history();

			await rm(join(repo, 'a.txt'));
			await put(repo, 'a.txt/inner.txt', 'inner\n');
			const sandbox = await open(transfer);
			const handed = await hand_in({ repo, sandbox, name: 'agent' });

			expect(await sh(sandbox, 'cat a.txt/inner.txt')).toBe('inner');
			expect(await sh(sandbox, 'git status --porcelain')).toBe('');
			await put(sandbox.root, 'a.txt/more.txt', 'more\n');

			const back = await hand_back({
				repo,
				sandbox,
				hand_in: handed,
				name: 'agent',
			});

			expect(
				await git(
					repo,
					'diff',
					'--name-status',
					handed.base,
					back.commit,
				),
			).toBe('A\ta.txt/more.txt');
		});

		test('a folder that became a file', async () => {
			const repo = await repo_with_history();

			await put(repo, 'dir/x.txt', 'x\n');
			await put(repo, 'dir/y/z.txt', 'z\n');
			await commit(repo, 'dir');
			await rm(join(repo, 'dir'), { recursive: true });
			await put(repo, 'dir', 'now a file\n');
			const sandbox = await open(transfer);

			await hand_in({ repo, sandbox, name: 'agent' });
			expect(await sh(sandbox, 'cat dir')).toBe('now a file');
			expect(await sh(sandbox, 'git status --porcelain')).toBe('');
		});

		test('a deletion the user staged', async () => {
			const repo = await repo_with_history();

			await git(repo, 'rm', '-q', 'gone.txt');
			const sandbox = await open(transfer);
			const handed = await hand_in({ repo, sandbox, name: 'agent' });

			expect(
				await sh(sandbox, 'test -e gone.txt && echo there'),
			).toBe('');
			expect(
				await git(repo, 'ls-tree', '--name-only', handed.base),
			).not.toContain('gone.txt');
			await put(sandbox.root, 'q.txt', 'q\n');

			const back = await hand_back({
				repo,
				sandbox,
				hand_in: handed,
				name: 'agent',
			});

			expect(
				await git(
					repo,
					'diff',
					'--name-status',
					handed.base,
					back.commit,
				),
			).toBe('A\tq.txt');
		});

		test('modes, symlinks and empty files survive', async () => {
			const repo = await repo_with_history();

			await put(repo, 'run.sh', '#!/bin/sh\n');
			await commit(repo, 'script');
			await chmod(join(repo, 'run.sh'), 0o755);
			await put(repo, 'empty.txt', '');
			await symlink('a.txt', join(repo, 'link'));
			const sandbox = await open(transfer);
			const handed = await hand_in({ repo, sandbox, name: 'agent' });

			expect(handed.files).toBe(3);
			expect(await sh(sandbox, 'test -x run.sh && echo x')).toBe('x');
			expect(await sh(sandbox, 'readlink link')).toBe('a.txt');
			expect(
				await sh(sandbox, 'test -f empty.txt && wc -c < empty.txt'),
			).toBe('0');
			expect(await sh(sandbox, 'git status --porcelain')).toBe('');
			expect(
				await git(repo, 'diff', '--name-status', 'HEAD', handed.base),
			).toBe('A\tempty.txt\nA\tlink\nM\trun.sh');
		});
	},
);

test('with core.autocrlf=true a clean host sends nothing, a changed file arrives with its working-tree line endings', async () => {
	const repo = await new_repo();

	await git(repo, 'config', 'core.autocrlf', 'true');
	await put(repo, 'a.txt', 'one\r\ntwo\r\n');
	await put(repo, 'b.txt', 'b\r\n');
	await commit(repo, 'first');

	const clean = await hand_in({
		repo,
		sandbox: await open('api'),
		name: 'agent',
	});

	expect(clean.files).toBe(0);
	expect(clean.baseline).toBe(await git(repo, 'rev-parse', 'HEAD'));

	await put(repo, 'a.txt', 'one\r\ntwo\r\nthree\r\n');
	const sandbox = await open('api');
	const handed = await hand_in({ repo, sandbox, name: 'agent' });

	expect(handed.files).toBe(1);
	expect(
		await sh(sandbox, 'git show HEAD~1:b.txt | od -c | head -1'),
	).toContain('b');
	expect(await sh(sandbox, 'git diff --numstat HEAD~1 HEAD')).toBe(
		'3\t2\ta.txt',
	);
});

test('a repository far over the cap is not bundled', async () => {
	const repo = await repo_with_history();

	// Over four times the 4 MiB shell-only cap.
	await put(repo, 'huge.bin', randomBytes(17 * 1024 * 1024));
	await commit(repo, 'huge');
	const sandbox = await open('shell');
	const handed = await hand_in({ repo, sandbox, name: 'agent' });

	expect(handed.history.sent).toBe(false);
	expect(handed.history.note).toContain(
		'far over the 4 MB limit for a bundle',
	);
}, 120_000);
