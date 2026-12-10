import { rejects } from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import {
	existsSync,
	mkdtempSync,
	readFileSync,
	realpathSync,
	rmSync,
	writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vite-plus/test';
import {
	create_worktree_opener,
	default_guardrails,
	open_worktree,
	shipped_policy,
} from './index.ts';

let repo: string;
let data: string;

function git(cwd: string, ...args: string[]) {
	return execFileSync('git', args, {
		cwd,
		encoding: 'utf8',
		env: {
			...process.env,
			GIT_AUTHOR_NAME: 't',
			GIT_AUTHOR_EMAIL: 't@t',
			GIT_COMMITTER_NAME: 't',
			GIT_COMMITTER_EMAIL: 't@t',
		},
	});
}

beforeEach(() => {
	repo = realpathSync(
		mkdtempSync(join(tmpdir(), 'svarness-worktree-test-')),
	);
	data = mkdtempSync(join(tmpdir(), 'svarness-worktree-data-'));
	git(repo, 'init', '-q', '-b', 'main');
	writeFileSync(join(repo, 'a.txt'), 'one\n');
	git(repo, 'add', '.');
	git(repo, 'commit', '-q', '-m', 'first');
});

afterEach(() => {
	rmSync(repo, { recursive: true, force: true });
	rmSync(data, { recursive: true, force: true });
});

const branches = () =>
	git(repo, 'branch', '--format=%(refname:short)').trim().split('\n');

test('a worktree is a new branch from HEAD, outside the checkout', async () => {
	const tree = await open_worktree(repo, 'a', { folder: data });

	expect(tree.branch).toBe('agents/a');
	expect(readFileSync(join(tree.root, 'a.txt'), 'utf8')).toBe(
		'one\n',
	);
	expect(git(tree.root, 'branch', '--show-current').trim()).toBe(
		'agents/a',
	);
	expect(git(repo, 'status', '--porcelain')).toBe('');
	expect(tree.root.startsWith(realpathSync(data))).toBe(true);
	expect(tree.notes).toEqual([]);
	await tree.close();
});

test('a worktree is refused outside a git repository', async () => {
	const plain = mkdtempSync(join(tmpdir(), 'svarness-plain-test-'));

	try {
		await rejects(open_worktree(plain, 'a', { folder: data }), {
			message: /not in one/,
		});
	} finally {
		rmSync(plain, { recursive: true, force: true });
	}
});

test('a repository with no commit is refused', async () => {
	const empty = mkdtempSync(join(tmpdir(), 'svarness-empty-test-'));

	try {
		git(empty, 'init', '-q');
		await rejects(open_worktree(empty, 'a', { folder: data }), {
			message: /has none/,
		});
	} finally {
		rmSync(empty, { recursive: true, force: true });
	}
});

test('names that are not safe folder names are refused', async () => {
	for (const name of ['', '../x', 'a/b', '-x', 'a b'])
		await rejects(open_worktree(repo, name, { folder: data }), {
			message: /usable agent name/,
		});
});

test('uncommitted changes are not carried over, and a note says so', async () => {
	writeFileSync(join(repo, 'a.txt'), 'changed\n');
	writeFileSync(join(repo, 'new.txt'), 'new\n');
	const tree = await open_worktree(repo, 'a', { folder: data });

	expect(readFileSync(join(tree.root, 'a.txt'), 'utf8')).toBe(
		'one\n',
	);
	expect(existsSync(join(tree.root, 'new.txt'))).toBe(false);
	expect(tree.notes.join(' ')).toContain('uncommitted changes');
	await tree.close();
	expect(readFileSync(join(repo, 'a.txt'), 'utf8')).toBe('changed\n');
});

test('closing with no changes removes the folder and the branch', async () => {
	const tree = await open_worktree(repo, 'a', { folder: data });
	const result = await tree.close();

	expect(result).toEqual({
		branch: 'agents/a',
		kept: false,
		commits: 0,
		diffstat: '',
		base: git(repo, 'rev-parse', 'HEAD').trim(),
	});
	expect(existsSync(tree.root)).toBe(false);
	expect(branches()).toEqual(['main']);
	expect(await tree.close()).toBe(result);
});

test('closing commits what is left and keeps the branch', async () => {
	const tree = await open_worktree(repo, 'a', { folder: data });
	writeFileSync(join(tree.root, 'a.txt'), 'one\ntwo\n');
	writeFileSync(join(tree.root, 'b.txt'), 'b\n');
	const result = await tree.close();

	expect(result).toMatchObject({
		branch: 'agents/a',
		kept: true,
		commits: 1,
	});
	expect(result.diffstat).toContain('a.txt');
	expect(result.diffstat).toContain('b.txt');
	expect(result.diffstat).toContain('2 files changed');
	expect(existsSync(tree.root)).toBe(false);
	expect(branches()).toEqual(['agents/a', 'main']);
	expect(
		git(repo, 'log', '-1', '--format=%s', 'agents/a').trim(),
	).toBe('Agent a: changes left in the worktree');
	// The user's checkout is untouched.
	expect(git(repo, 'status', '--porcelain')).toBe('');
	expect(readFileSync(join(repo, 'a.txt'), 'utf8')).toBe('one\n');
});

test('closing keeps the commits an agent made itself', async () => {
	const tree = await open_worktree(repo, 'a', { folder: data });
	writeFileSync(join(tree.root, 'c.txt'), 'c\n');
	git(tree.root, 'add', '.');
	git(tree.root, 'commit', '-q', '-m', 'mine');
	const result = await tree.close();

	expect(result).toMatchObject({ kept: true, commits: 1 });
	expect(
		git(repo, 'log', '-1', '--format=%s', 'agents/a').trim(),
	).toBe('mine');
});

test('a kept branch blocks a new agent of the same name', async () => {
	const tree = await open_worktree(repo, 'a', { folder: data });
	writeFileSync(join(tree.root, 'b.txt'), 'b\n');
	await tree.close();
	await rejects(open_worktree(repo, 'a', { folder: data }), {
		message: /already exists/,
	});
});

test('ports are rooted in the worktree with the same guardrails', async () => {
	const open = create_worktree_opener(repo, {
		guardrails: default_guardrails,
		policy: shipped_policy,
		worktrees: data,
	});

	const tree = await open('a');

	try {
		expect(tree.ports.shell.cwd).toBe(tree.root);

		const run = await tree.ports.shell.run('pwd', {
			timeout_ms: 10_000,
			signal: new AbortController().signal,
			on_output: () => {},
		});

		expect(run.output.trim()).toBe(tree.root);
		const signal = new AbortController().signal;
		const target = await tree.ports.writer.resolve('out.txt', signal);

		expect(target.review).toBe(false);
		expect(
			await tree.ports.writer.write(target.path, null, 'hi', signal),
		).toBe('applied');
		expect(readFileSync(join(tree.root, 'out.txt'), 'utf8')).toBe(
			'hi',
		);
		expect(existsSync(join(repo, 'out.txt'))).toBe(false);

		// The user's checkout is the wrong folder: refused with the right
		// path, not sent to the user for review.
		await rejects(
			tree.ports.writer.resolve(join(repo, 'src/a.ts'), signal),
			{
				message: `${join(repo, 'src/a.ts')} is in the user's checkout, not in your worktree. Write ${join(tree.root, 'src/a.ts')} instead.`,
			},
		);
		expect(tree.intro).toContain(
			`worktree of your own at ${tree.root}`,
		);

		// The guardrails still review secrets and paths outside the root.
		await rejects(tree.ports.writer.resolve('.env', signal), {
			message: /denylist/,
		});
		expect(
			(await tree.ports.writer.resolve('../escape.txt', signal))
				.review,
		).toBe(true);
	} finally {
		await tree.close();
	}
});
