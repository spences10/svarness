import { execFileSync } from 'node:child_process';
import {
	chmodSync,
	mkdirSync,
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
	merge_branch,
	open_worktree,
	publish_branch,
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
		mkdtempSync(join(tmpdir(), 'svarness-branch-test-')),
	);
	data = mkdtempSync(join(tmpdir(), 'svarness-branch-data-'));
	git(repo, 'init', '-q', '-b', 'main');
	writeFileSync(join(repo, 'a.txt'), 'one\ntwo\nthree\n');
	writeFileSync(join(repo, 'b.txt'), 'bee\n');
	git(repo, 'add', '.');
	git(repo, 'commit', '-q', '-m', 'first');
});

afterEach(() => {
	rmSync(repo, { recursive: true, force: true });
	rmSync(data, { recursive: true, force: true });
});

// An agent's branch with one commit: a.txt changed, c.txt added.
async function agent_branch(name = 'x') {
	const tree = await open_worktree(repo, name, { folder: data });

	writeFileSync(join(tree.root, 'a.txt'), 'one\nTWO\nthree\n');
	writeFileSync(join(tree.root, 'c.txt'), 'new\n');
	const result = await tree.close();

	return { branch: result.branch, base: result.base };
}

const read = (name: string) => readFileSync(join(repo, name), 'utf8');
const head = () => git(repo, 'rev-parse', 'HEAD').trim();

test('a clean merge brings the branch in and keeps it', async () => {
	const reviewed = await agent_branch();
	const outcome = await merge_branch(repo, reviewed);

	expect(outcome.ok).toBe(true);
	expect(read('a.txt')).toBe('one\nTWO\nthree\n');
	expect(read('c.txt')).toBe('new\n');
	expect(git(repo, 'status', '--porcelain')).toBe('');
});

test('a merge when the checkout has moved on makes a merge commit', async () => {
	const reviewed = await agent_branch();

	writeFileSync(join(repo, 'b.txt'), 'moved on\n');
	git(repo, 'commit', '-qam', 'later');
	const outcome = await merge_branch(repo, reviewed);

	expect(outcome.ok).toBe(true);
	expect(read('b.txt')).toBe('moved on\n');
	expect(read('c.txt')).toBe('new\n');
	expect(
		git(repo, 'rev-list', '--parents', '-1', 'HEAD').split(' '),
	).toHaveLength(3);
});

test('a conflict leaves the checkout and the branch as they were', async () => {
	const reviewed = await agent_branch();

	writeFileSync(join(repo, 'a.txt'), 'one\nOTHER\nthree\n');
	git(repo, 'commit', '-qam', 'conflicting');
	writeFileSync(join(repo, 'b.txt'), 'unrelated edit\n');
	const before = head();
	const tip = git(repo, 'rev-parse', reviewed.branch);
	const outcome = await merge_branch(repo, reviewed);

	expect(outcome.ok).toBe(false);

	if (!outcome.ok) {
		expect(outcome.reason).toContain('a.txt');
		expect(outcome.reason).toContain('conflicts');
	}

	expect(head()).toBe(before);
	expect(read('a.txt')).toBe('one\nOTHER\nthree\n');
	expect(read('b.txt')).toBe('unrelated edit\n');
	expect(git(repo, 'rev-parse', reviewed.branch)).toBe(tip);
	expect(git(repo, 'status', '--porcelain')).toBe(' M b.txt\n');
	expect(() =>
		git(repo, 'rev-parse', '-q', '--verify', 'MERGE_HEAD'),
	).toThrow();
});

test('uncommitted changes to a file the branch changes refuse the merge', async () => {
	const reviewed = await agent_branch();

	writeFileSync(join(repo, 'a.txt'), 'mine\n');
	const outcome = await merge_branch(repo, reviewed);

	expect(outcome.ok).toBe(false);

	if (!outcome.ok) expect(outcome.reason).toContain('a.txt');
	expect(read('a.txt')).toBe('mine\n');
	expect(() =>
		git(
			repo,
			'rev-parse',
			'--verify',
			'--quiet',
			'refs/heads/agents/x^{commit}',
		),
	).not.toThrow();
});

test('an untracked file the branch would create refuses the merge', async () => {
	const reviewed = await agent_branch();

	writeFileSync(join(repo, 'c.txt'), 'mine\n');
	const outcome = await merge_branch(repo, reviewed);

	expect(outcome.ok).toBe(false);

	if (!outcome.ok) expect(outcome.reason).toContain('c.txt');
	expect(read('c.txt')).toBe('mine\n');
});

test('uncommitted changes elsewhere do not stop the merge', async () => {
	const reviewed = await agent_branch();

	writeFileSync(join(repo, 'b.txt'), 'wip\n');
	const outcome = await merge_branch(repo, reviewed);

	expect(outcome.ok).toBe(true);
	expect(read('b.txt')).toBe('wip\n');
	expect(read('c.txt')).toBe('new\n');
});

test('staged changes refuse the merge', async () => {
	const reviewed = await agent_branch();

	writeFileSync(join(repo, 'b.txt'), 'staged\n');
	git(repo, 'add', 'b.txt');
	const outcome = await merge_branch(repo, reviewed);

	expect(outcome.ok).toBe(false);

	if (!outcome.ok) expect(outcome.reason).toContain('staged');
});

test('only an agent branch is merged or published', async () => {
	for (const act of [merge_branch, publish_branch]) {
		const outcome = await act(repo, { branch: 'main' });

		expect(outcome.ok).toBe(false);
	}
});

// `main` follows a remote, and `gh` is a script that answers `answer`.
function with_remote(answer: string) {
	const remote = join(data, 'remote.git');
	const bin = join(data, 'bin');

	git(data, 'init', '-q', '--bare', remote);
	git(repo, 'remote', 'add', 'origin', remote);
	git(repo, 'push', '-q', '-u', 'origin', 'main');
	mkdirSync(bin);
	writeFileSync(join(bin, 'gh'), `#!/bin/sh\n${answer}\n`);
	chmodSync(join(bin, 'gh'), 0o755);

	const path = process.env.PATH;

	process.env.PATH = `${bin}:${path}`;

	return {
		pushed: () => git(remote, 'branch', '--list', 'agents/*').trim(),
		done: () => (process.env.PATH = path),
	};
}

test('publishing pushes the branch and opens a pull request', async () => {
	const reviewed = await agent_branch();
	const remote = with_remote('echo https://example.test/pr/1');

	try {
		expect(await publish_branch(repo, reviewed)).toEqual({
			ok: true,
			text: 'https://example.test/pr/1',
		});
		expect(remote.pushed()).toBe('agents/x');
		// The checkout is as it was.
		expect(read('a.txt')).toBe('one\ntwo\nthree\n');
	} finally {
		remote.done();
	}
});

test('nothing is pushed when gh cannot reach the repository, or no remote is followed', async () => {
	const reviewed = await agent_branch();

	expect(await publish_branch(repo, reviewed)).toEqual({
		ok: false,
		reason: 'The current branch follows no remote.',
	});

	const remote = with_remote('echo not signed in >&2; exit 1');

	try {
		expect(await publish_branch(repo, reviewed)).toEqual({
			ok: false,
			reason: 'not signed in',
		});
		expect(remote.pushed()).toBe('');
	} finally {
		remote.done();
	}
});

test('a branch that is gone is refused', async () => {
	const outcome = await merge_branch(repo, { branch: 'agents/none' });

	expect(outcome).toEqual({
		ok: false,
		reason: 'The branch agents/none is gone.',
	});
});
