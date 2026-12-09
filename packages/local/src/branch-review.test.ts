import { afterEach, beforeEach, expect, test } from 'vite-plus/test';
import { execFileSync } from 'node:child_process';
import {
	mkdtempSync,
	readFileSync,
	realpathSync,
	rmSync,
	writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
	branch_diff,
	discard_branch,
	merge_branch,
	open_worktree,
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

test('the diff is against where the branch started, not the checkout now', async () => {
	const reviewed = await agent_branch();

	writeFileSync(join(repo, 'b.txt'), 'moved on\n');
	git(repo, 'commit', '-qam', 'later');
	const text = await branch_diff(repo, reviewed);

	expect(text).toContain('-two');
	expect(text).toContain('+TWO');
	expect(text).toContain('c.txt');
	expect(text).not.toContain('moved on');
	// Without the recorded base, the merge base gives the same diff.
	expect(await branch_diff(repo, { branch: reviewed.branch })).toBe(
		text,
	);
});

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

test('discard deletes the branch and says how to bring it back', async () => {
	const reviewed = await agent_branch();
	const outcome = await discard_branch(repo, reviewed);

	expect(outcome.ok).toBe(true);

	if (outcome.ok)
		expect(outcome.text).toContain('git branch agents/x');
	expect(git(repo, 'branch', '--list', 'agents/*')).toBe('');
});

test('only an agent branch is merged or deleted', async () => {
	for (const act of [merge_branch, discard_branch]) {
		const outcome = await act(repo, { branch: 'main' });

		expect(outcome.ok).toBe(false);
	}

	expect(git(repo, 'branch', '--list', 'main')).toContain('main');
});

test('a branch that is gone is refused', async () => {
	const outcome = await merge_branch(repo, { branch: 'agents/none' });

	expect(outcome).toEqual({
		ok: false,
		reason: 'The branch agents/none is gone.',
	});
});
