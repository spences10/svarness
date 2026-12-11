import {
	Conversation,
	type ChatMessage,
	type ChatModel,
	type FileChange,
} from '@svarness/core';
import { execFileSync } from 'node:child_process';
import {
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
import { case_name_of, eval_command } from './eval-command.ts';

const scratch = await realpath(
	await mkdtemp(join(tmpdir(), 'svarness-eval-command-')),
);

afterAll(() => rm(scratch, { recursive: true, force: true }));

const git = (cwd: string, ...args: string[]) =>
	execFileSync(
		'git',
		['-c', 'user.name=t', '-c', 'user.email=t@t', ...args],
		{ cwd, encoding: 'utf8' },
	).trim();

const model: ChatModel = { async reply() {} };

const change = (
	before: string | null,
	after: string,
	status: FileChange['status'] = 'applied',
): FileChange => ({ path: 'a.txt', before, after, status });

// A session: each turn's user message and an assistant reply that made
// the given changes.
function session(...turns: [string, FileChange[]][]) {
	const chat = new Conversation({ model });

	chat.restore(
		turns.flatMap(([text, changes]): ChatMessage[] => [
			{ role: 'user', text },
			{ role: 'assistant', text: 'ok', changes },
		]),
	);

	return chat;
}

let count = 0;

async function project(commit = true) {
	const root = join(scratch, `project-${count++}`);
	await mkdir(root);
	git(root, 'init', '-q');
	await writeFile(join(root, 'a.txt'), 'old\n');

	if (commit) {
		git(root, 'add', '-A');
		git(root, 'commit', '-qm', 'first');
	}

	return root;
}

const with_check = {
	check: 'pnpm test',
	check_argv: ['pnpm', 'test'],
};

const no_check = { check: '', check_argv: undefined };

const at = (workspace: string, title?: string) => ({
	workspace,
	session_title: () =>
		title ? { title, source: 'manual' as const } : undefined,
});

test('it saves the latest turn that changed files, with the /check command as its check', async () => {
	const root = await project();
	await writeFile(join(root, 'a.txt'), 'two\n');

	const chat = session(
		['first ask', [change('old\n', 'one\n')]],
		['Make it two', [change('one\n', 'two\n')]],
		['just talk', []],
	);

	const result = await eval_command(
		'save',
		chat,
		with_check,
		at(root, 'My session'),
	);

	expect(result.text).toStartWith(
		'Saved eval case my-session · .svarness/evals/my-session/ · turn 2',
	);

	expect(result.text).toContain(
		'svarness eval run --case my-session --model',
	);

	const dir = join(root, '.svarness', 'evals', 'my-session');

	expect(
		JSON.parse(await readFile(join(dir, 'case.json'), 'utf8')),
	).toEqual({
		prompt: 'Make it two',
		base: {
			commit: git(root, 'rev-parse', 'HEAD'),
			patch: 'start.patch',
		},
		setup: [],
		checks: [{ name: 'pnpm test', argv: ['pnpm', 'test'] }],
	});

	// The start is what the turn began with: `one`, the first turn's text.
	expect(await readFile(join(dir, 'start.patch'), 'utf8')).toContain(
		'+one',
	);
	expect(await readFile(join(root, 'a.txt'), 'utf8')).toBe('two\n');
});

test('with no /check set the case has no checks, and the result says to add one', async () => {
	const root = await project();
	await writeFile(join(root, 'a.txt'), 'new\n');

	const result = await eval_command(
		'save named',
		session(['Change it', [change('old\n', 'new\n')]]),
		no_check,
		at(root),
	);

	expect(result.text).toContain('"checks": []');
	expect(result.text).toContain('rejects it until you add one');

	expect(
		JSON.parse(
			await readFile(
				join(root, '.svarness', 'evals', 'named', 'case.json'),
				'utf8',
			),
		).checks,
	).toEqual([]);
});

test('a reverted change still counts as written, and an undone turn is not saved', async () => {
	const root = await project();

	const reverted = session([
		'Change it',
		[change('old\n', 'new\n', 'reverted')],
	]);

	await expect(
		eval_command('save', reverted, with_check, at(root)),
	).rejects.toThrow('No turn has changed files');

	const later = session(
		['Change it', [change('old\n', 'new\n')]],
		['and again', [change('new\n', 'newer\n', 'reverted')]],
	);

	await writeFile(join(root, 'a.txt'), 'new\n');

	expect(
		(await eval_command('save x', later, with_check, at(root))).text,
	).toContain('turn 1');
});

test('it refuses outside a repository, with no turn that changed files, over a change too large to keep, and for a name that exists', async () => {
	const plain = join(scratch, 'plain');
	await mkdir(plain);

	await expect(
		eval_command(
			'save',
			session(['x', [change('a', 'b')]]),
			with_check,
			at(plain),
		),
	).rejects.toThrow('not in a git repository');

	const root = await project();

	await expect(
		eval_command('save', session(['talk', []]), with_check, at(root)),
	).rejects.toThrow('No turn has changed files yet.');

	await expect(
		eval_command(
			'save',
			session(['x', [{ ...change('', ''), omitted: true }]]),
			with_check,
			at(root),
		),
	).rejects.toThrow('256 KiB');

	// Nothing was written by the refusals.
	expect(
		await readdir(join(root, '.svarness')).catch(() => []),
	).toEqual([]);

	const chat = session(['x', [change('old\n', 'new\n')]]);
	await eval_command('save once', chat, with_check, at(root));

	await expect(
		eval_command('save once', chat, with_check, at(root)),
	).rejects.toThrow('already exists');
});

test('it refuses a repository with no commits, and a turn still running', async () => {
	const root = await project(false);

	await expect(
		eval_command(
			'save',
			session(['x', [change('old\n', 'new\n')]]),
			with_check,
			at(root),
		),
	).rejects.toThrow('no commits yet');

	const busy = session(['x', [change('old\n', 'new\n')]]);
	busy.phase = 'replying';

	await expect(
		eval_command('save', busy, with_check, at(root)),
	).rejects.toThrow('Finish the current turn');
});

test('other arguments get the usage', async () => {
	const root = await project();

	for (const args of ['', 'list', 'save two words'])
		expect(
			(
				await eval_command(
					args,
					session(['x', [change('a', 'b')]]),
					with_check,
					at(root),
				)
			).text,
		).toStartWith('/eval save [name]');
});

test('a name is made from text', () => {
	expect(case_name_of('Fix the Login bug!')).toBe(
		'fix-the-login-bug',
	);
	expect(case_name_of('???')).toBe('case');

	expect(case_name_of('a'.repeat(80)).length).toBeLessThanOrEqual(48);
});

test('it names the untracked files copied into start.patch, and prints no line when there are none', async () => {
	const root = await project();
	await writeFile(join(root, 'a.txt'), 'new\n');
	const chat = session(['Change it', [change('old\n', 'new\n')]]);

	expect(
		(await eval_command('save plain', chat, no_check, at(root))).text,
	).not.toContain('Untracked files');

	await writeFile(join(root, '.env'), 'SECRET=1\n');

	expect(
		(await eval_command('save with-env', chat, no_check, at(root)))
			.text,
	).toContain('Untracked files copied into start.patch: .env.');
});
