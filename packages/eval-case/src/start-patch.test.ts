import { git_output } from '@svarness/workspace-host/git';
import { execFileSync } from 'node:child_process';
import {
	chmod,
	mkdir,
	mkdtemp,
	readdir,
	readFile,
	realpath,
	rm,
	writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, expect, test } from 'vite-plus/test';
import { start_patch } from './start-patch.ts';

const scratch = await realpath(
	await mkdtemp(join(tmpdir(), 'svarness-start-patch-')),
);

afterAll(() => rm(scratch, { recursive: true, force: true }));

const git = (cwd: string, ...args: string[]) =>
	execFileSync(
		'git',
		['-c', 'user.name=t', '-c', 'user.email=t@t', ...args],
		{ cwd, encoding: 'utf8' },
	);

const in_git = (path: string) =>
	path === '.git' || path.startsWith('.git/');

let count = 0;

// A repository with one commit holding the given files.
async function repo(files: Record<string, string>) {
	const root = join(scratch, `repo-${count++}`);
	await mkdir(root);
	git(root, 'init', '-q');
	await put(root, files);
	git(root, 'add', '-A');
	git(root, 'commit', '-qm', 'first');

	return root;
}

async function put(root: string, files: Record<string, string>) {
	for (const [path, text] of Object.entries(files)) {
		await mkdir(join(root, path, '..'), { recursive: true });
		await writeFile(join(root, path), text);
	}
}

// Everything git can say about the repository's state, which saving must
// leave alone.
async function state(root: string) {
	return {
		index: git(root, 'ls-files', '-s'),
		status: git(root, 'status', '--porcelain', '-uall'),
		tree: await Promise.all(
			(await readdir(root, { recursive: true }))
				.filter((p) => !in_git(p))
				.sort()
				.map(async (p) =>
					readFile(join(root, p), 'utf8').catch(() => 'dir'),
				),
		),
	};
}

// The files a checkout of `commit` with `patch` applied at the root has.
async function start_of(root: string, commit: string, patch: Buffer) {
	const tree = join(scratch, `start-${count++}`);
	git(root, 'worktree', 'add', '-q', '--detach', tree, commit);
	const file = join(scratch, `patch-${count++}`);
	await writeFile(file, patch);

	if (patch.length) git(tree, 'apply', file);

	const files: Record<string, string> = {};

	for (const path of (
		await readdir(tree, { recursive: true })
	).sort())
		if (!in_git(path))
			await readFile(join(tree, path), 'utf8').then(
				(text) => (files[path] = text),
				() => undefined,
			);

	return files;
}

test('Git preserves binary input and output above the default execFile cap', async () => {
	const root = await repo({ 'a.txt': 'one\n' });
	const input = Buffer.alloc(1_048_577, 0xff);
	input[0] = 0;

	const hash = await git_output(
		root,
		['hash-object', '-w', '--stdin'],
		{ input },
	);

	const args = ['cat-file', 'blob', hash.toString().trim()];
	expect((await git_output(root, args)).equals(input)).toBe(true);
	await expect(
		git_output(root, args, { max_buffer: 32 }),
	).rejects.toThrow(/maxBuffer/);
});

test('a clean tree gives the text before the turn and leaves the repository alone', async () => {
	const root = await repo({ 'a.txt': 'one\n', 'b.txt': 'b\n' });
	await put(root, { 'a.txt': 'two\n' });
	const was = await state(root);

	const result = await start_patch(root, [
		{ path: 'a.txt', before: 'one\n' },
	]);

	expect(result.patch.length).toBe(0);
	expect(result.commit).toBe(git(root, 'rev-parse', 'HEAD').trim());
	expect(await state(root)).toEqual(was);
});

test('a turn started on a dirty tree keeps what differed from HEAD and takes the turn back out', async () => {
	const root = await repo({
		'a.txt': 'a0\n',
		'b.txt': 'b0\n',
		'gone.txt': 'gone\n',
		'run.sh': '#!/bin/sh\n',
	});

	await chmod(join(root, 'run.sh'), 0o755);
	git(root, 'add', 'run.sh');
	git(root, 'commit', '-qm', 'exec');
	await put(root, { '.gitignore': 'ignored.txt\n' });
	git(root, 'add', '.gitignore');
	git(root, 'commit', '-qm', 'ignore');
	// Before the turn: a.txt edited, gone.txt removed, scratch.txt untracked
	// (and ignored.txt, which is not).
	await rm(join(root, 'gone.txt'));
	await put(root, {
		'scratch.txt': 'mine\n',
		'ignored.txt': 'no\n',
	});

	// The turn: a.txt edited again, a new file, a tracked one edited, and
	// the untracked one extended.
	const before_a = 'a-dirty\n';
	await put(root, {
		'a.txt': 'a-after\n',
		'new.txt': 'made by the turn\n',
		'b.txt': 'b-after\n',
		'scratch.txt': 'mine\nand more\n',
		'run.sh': '#!/bin/sh\necho hi\n',
	});
	const was = await state(root);

	const result = await start_patch(root, [
		{ path: 'a.txt', before: before_a },
		{ path: 'new.txt', before: null },
		{ path: 'b.txt', before: 'b0\n' },
		{ path: 'scratch.txt', before: 'mine\n' },
		{ path: 'run.sh', before: '#!/bin/sh\n' },
		// A second change to a file keeps the first one's text.
		{ path: 'a.txt', before: 'a-after\n' },
	]);

	expect(await state(root)).toEqual(was);

	const start = await start_of(root, result.commit, result.patch);

	expect(start).toEqual({
		'.gitignore': 'ignored.txt\n',
		'a.txt': before_a,
		'b.txt': 'b0\n',
		'scratch.txt': 'mine\n',
		'run.sh': '#!/bin/sh\n',
	});
	expect(result.files).toBe(3);
});

test('a file that is unchanged by the turn is in the patch as it was', async () => {
	const root = await repo({ 'a.txt': 'a\n', 'b.txt': 'b\n' });
	await put(root, { 'b.txt': 'user edit\n', 'a.txt': 'turn\n' });

	const result = await start_patch(root, [
		{ path: 'a.txt', before: 'a\n' },
	]);

	expect(await start_of(root, result.commit, result.patch)).toEqual({
		'a.txt': 'a\n',
		'b.txt': 'user edit\n',
	});
});

test('a workspace below the repository root: paths are from the root, and the case folders are left out', async () => {
	const root = await repo({
		'top.txt': 't\n',
		'..notes/src/a.txt': 'a0\n',
	});

	const workspace = join(root, '..notes');

	await put(workspace, {
		'src/a.txt': 'a1\n',
		'src/new.txt': 'n\n',
		'.svarness/evals/earlier/case.json': '{}\n',
		'notes.txt': 'user note\n',
	});

	const result = await start_patch(workspace, [
		{ path: 'src/a.txt', before: 'a0\n' },
		{ path: 'src/new.txt', before: null },
		// Absolute, as the tools record a path outside the workspace.
		{ path: join(root, 'top.txt'), before: 't\n' },
	]);

	expect(result.outside).toEqual([]);
	expect(result.untracked).toEqual(['..notes/notes.txt']);
	expect(await start_of(root, result.commit, result.patch)).toEqual({
		'top.txt': 't\n',
		'..notes/src/a.txt': 'a0\n',
		'..notes/notes.txt': 'user note\n',
	});
	expect(result.patch.toString()).toContain(
		'diff --git a/..notes/notes.txt',
	);
});

test('a path outside the repository is reported and left out', async () => {
	const root = await repo({ 'a.txt': 'a\n' });

	const result = await start_patch(root, [
		{ path: join(scratch, 'elsewhere.txt'), before: null },
	]);

	expect(result.outside).toEqual([join(scratch, 'elsewhere.txt')]);
});

test('it refuses outside a git repository', async () => {
	const plain = join(scratch, 'plain');
	await mkdir(plain);

	await expect(start_patch(plain, [])).rejects.toThrow(
		'not in a git repository',
	);
});

test('it refuses a repository with no commits', async () => {
	const empty = join(scratch, 'empty');
	await mkdir(empty);
	git(empty, 'init', '-q');

	await expect(start_patch(empty, [])).rejects.toThrow(
		'no commits yet',
	);
});

test('it refuses a change whose text was too large to keep', async () => {
	const root = await repo({ 'big.txt': 'x\n' });

	await expect(
		start_patch(root, [
			{ path: 'big.txt', before: '', omitted: true },
		]),
	).rejects.toThrow('256 KiB');
});

test('untracked files that are not ignored are named; a file the turn created is not', async () => {
	const root = await repo({
		'a.txt': 'a\n',
		'.gitignore': 'skip.txt\n',
	});

	await put(root, {
		'.env': 'SECRET=1\n',
		'skip.txt': 'ignored\n',
		'made.txt': 'by the turn\n',
		'pkg/note.txt': 'n\n',
		'.svarness/evals/x/case.json': '{}\n',
	});

	const result = await start_patch(root, [
		{ path: 'made.txt', before: null },
	]);

	expect(result.untracked.toSorted()).toEqual([
		'.env',
		'pkg/note.txt',
	]);
});

test('no untracked files gives an empty list', async () => {
	const root = await repo({ 'a.txt': 'a\n' });

	expect((await start_patch(root, [])).untracked).toEqual([]);
});
