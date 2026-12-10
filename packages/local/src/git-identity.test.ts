import { afterEach, beforeEach, expect, test } from 'vite-plus/test';
import { execFileSync } from 'node:child_process';
import {
	mkdtempSync,
	realpathSync,
	rmSync,
	writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
	git_identity,
	merge_branch,
	open_worktree,
	placeholder_note,
} from './index.ts';

let repo: string;
let data: string;
const saved = { ...process.env };

function git(cwd: string, ...args: string[]) {
	return execFileSync('git', args, { cwd, encoding: 'utf8' });
}

beforeEach(() => {
	repo = realpathSync(
		mkdtempSync(join(tmpdir(), 'svarness-identity-test-')),
	);
	data = mkdtempSync(join(tmpdir(), 'svarness-identity-data-'));
	// No identity from the machine running the tests.
	process.env.GIT_CONFIG_GLOBAL = '/dev/null';
	process.env.GIT_CONFIG_NOSYSTEM = '1';
	process.env.GIT_CONFIG_COUNT = '0';

	for (const key of Object.keys(process.env))
		if (/^GIT_(AUTHOR|COMMITTER)_/.test(key)) delete process.env[key];
	git(repo, 'init', '-q', '-b', 'main');
	writeFileSync(join(repo, 'a.txt'), 'one\n');
	git(repo, 'add', '.');
	git(
		repo,
		'-c',
		'user.name=Setup',
		'-c',
		'user.email=setup@example.com',
		'commit',
		'-q',
		'-m',
		'first',
	);
});

afterEach(() => {
	process.env = { ...saved };
	rmSync(repo, { recursive: true, force: true });
	rmSync(data, { recursive: true, force: true });
});

const set_identity = () => {
	git(repo, 'config', 'user.name', 'Ada Lovelace');
	git(repo, 'config', 'user.email', 'ada@example.com');
};

const author = (cwd: string, ref: string) =>
	git(cwd, 'log', '-1', '--format=%an <%ae> / %cn <%ce>', ref).trim();

async function branch_with_change() {
	const tree = await open_worktree(repo, 'x', { folder: data });

	writeFileSync(join(tree.root, 'b.txt'), 'new\n');
	const result = await tree.close();

	return result;
}

test('the identity is what git config gives', async () => {
	set_identity();

	expect(await git_identity(repo)).toEqual({
		name: 'Ada Lovelace',
		email: 'ada@example.com',
		placeholder: false,
	});
});

test('a part the user has not set is the placeholder, and says so', async () => {
	git(repo, 'config', 'user.email', 'ada@example.com');
	const identity = await git_identity(repo);

	expect(identity).toEqual({
		name: 'svarness',
		email: 'ada@example.com',
		placeholder: true,
	});
	expect(placeholder_note(identity)).toContain('svarness');
});

test('work left in a worktree is committed as the user', async () => {
	set_identity();
	const result = await branch_with_change();

	expect(author(repo, result.branch)).toBe(
		'Ada Lovelace <ada@example.com> / Ada Lovelace <ada@example.com>',
	);
	expect(result.note).toBeUndefined();
});

test('without an identity the worktree commit is the placeholder, with a note', async () => {
	const result = await branch_with_change();

	expect(author(repo, result.branch)).toBe(
		'svarness <svarness@localhost> / svarness <svarness@localhost>',
	);
	expect(result.note).toMatch(/no user\.name and user\.email/);
});

test('a merge commit is by the user', async () => {
	set_identity();
	const tree = await open_worktree(repo, 'm', { folder: data });

	writeFileSync(join(tree.root, 'd.txt'), 'agent\n');
	const result = await tree.close();

	// The checkout moves on, so the merge is not a fast-forward.
	writeFileSync(join(repo, 'c.txt'), 'diverge\n');
	git(repo, 'add', '.');
	git(repo, 'commit', '-q', '-m', 'diverge');

	expect((await merge_branch(repo, result)).ok).toBe(true);
	expect(author(repo, 'HEAD')).toBe(
		'Ada Lovelace <ada@example.com> / Ada Lovelace <ada@example.com>',
	);
});
