import { Conversation } from '@svarness/core';
import { memory_writer } from '@svarness/core/testing';
import type {
	ChatMessage,
	ChatModel,
	FileChange,
} from '@svarness/domain';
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
import {
	capture_turn,
	case_name_of,
	eval_turns,
	save_requested_case,
	replay_turns,
} from './eval-capture.ts';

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

const at = (workspace: string, title?: string) => ({
	workspace,
	session_title: () =>
		title ? { title, source: 'manual' as const } : undefined,
});

const run = (
	options: Parameters<typeof save_requested_case>[0],
	chat: Conversation,
	services: ReturnType<typeof at>,
	signal = new AbortController().signal,
) => save_requested_case(options, chat, services, signal);

test('it saves the latest retained change under the session title without a check', async () => {
	const root = await project();
	await writeFile(join(root, 'a.txt'), 'two\n');

	const chat = session(
		['first ask', [change('old\n', 'one\n')]],
		['Make it two', [change('one\n', 'two\n')]],
		['just talk', []],
	);

	const saved = await run({}, chat, at(root, 'My session'));

	expect(saved).toEqual({
		name: 'my-session',
		dir: join('.svarness', 'evals', 'my-session'),
		turn: 2,
		commit: git(root, 'rev-parse', 'HEAD'),
		patch: true,
		files: 1,
		check: false,
		commands: 0,
		compacted: false,
		images: 0,
		excluded: 0,
		untracked: [],
		outside: [],
	});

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
		checks: [],
	});

	expect(await readFile(join(dir, 'start.patch'), 'utf8')).toContain(
		'+one',
	);
	expect(await readFile(join(root, 'a.txt'), 'utf8')).toBe('two\n');
});

test('turns lists only retained edits by user number, masking before clipping without a workspace', async () => {
	const secret = 'very-private'.repeat(8);

	const chat = new Conversation({
		model,
		redact: (text) => text.replace(secret, 'hidden'),
	});

	chat.restore(
		session(
			['discussion', []],
			[`Fix\n${secret} now`, [change('a', 'b')]],
			['undone', [change('b', 'c', 'reverted')]],
			['Next '.repeat(20), [change('b', 'd')]],
		).messages,
	);

	const turns = eval_turns(chat.turns, chat.redact);

	expect(turns).toEqual([
		{ turn: 2, preview: 'Fix hidden now' },
		{ turn: 4, preview: expect.stringMatching(/^Next.*…$/) },
	]);
	expect(chat.messages[2].text).toContain(secret);
});

test('an earlier turn uses current HEAD but removes its edits and later writes, not shell changes', async () => {
	const root = await project();

	const chat = session(
		['discussion', []],
		['Fix this', [change('mine\n', 'new\n')]],
		[
			'Follow-up',
			[
				{ ...change(null, 'later\n'), path: 'b.txt' },
				{ ...change('private', 'hidden'), path: '.env' },
			],
		],
	);

	chat.messages[4].compaction = {
		summary: 'summary only',
		turns: 2,
		tokens_before: 200,
		tokens_after: 20,
		created_at: 1,
		files: ['a.txt'],
		skills: [],
		widgets: [],
	};
	chat.messages[5].commands = [
		{
			command: 'private',
			cwd: root,
			output: 'secret',
			status: 'done',
		},
	];
	await writeFile(join(root, 'a.txt'), 'new\n');
	await writeFile(join(root, 'b.txt'), 'later\n');
	await writeFile(join(root, '.gitignore'), '.env\n');
	git(root, 'add', '-A');
	git(root, 'commit', '-qm', 'later');
	await writeFile(join(root, 'shell.txt'), 'shell change\n');

	const saved = await run(
		{ name: 'fix', turn: 2, argv: ['node', '--test'] },
		chat,
		at(root),
	);

	const dir = join(root, '.svarness', 'evals', 'fix');
	const json = await readFile(join(dir, 'case.json'), 'utf8');
	const patch = await readFile(join(dir, 'start.patch'), 'utf8');

	expect(JSON.parse(json)).toEqual({
		prompt: 'Fix this',
		base: {
			commit: git(root, 'rev-parse', 'HEAD'),
			patch: 'start.patch',
		},
		setup: [],
		checks: [{ name: 'test', argv: ['node', '--test'] }],
	});
	expect(patch).toContain('+mine');
	expect(patch).toContain('-later');
	expect(patch).toContain('+shell change');
	expect(patch).not.toContain('private');
	expect(saved).toMatchObject({
		check: true,
		commands: 1,
		compacted: true,
		excluded: 1,
		untracked: ['shell.txt'],
	});
	expect(JSON.stringify(saved)).not.toContain('private');
});

test('a saved check keeps its exact argv without running it or returning it', async () => {
	const root = await project();
	const chat = session(['Fix it', [change('old\n', 'new\n')]]);

	const argv = [
		'node',
		'-e',
		'require("node:fs").writeFileSync("ran", "private")',
		'--',
		'--turn',
		'2',
		'--flag=a  b',
		'',
		'$HOME; *',
		'a\\b',
	];

	const saved = await run({ argv }, chat, at(root));
	const dir = join(root, '.svarness', 'evals', 'fix-it');

	const body = JSON.parse(
		await readFile(join(dir, 'case.json'), 'utf8'),
	);

	expect(body.checks).toEqual([{ name: 'test', argv }]);
	expect(JSON.stringify(saved)).not.toContain('private');
	expect(await readdir(root)).not.toContain('ran');
});

test('an invalid request never falls back to saving the latest change', async () => {
	const root = await project();

	const chat = session(
		['just talk', []],
		['change', [change('a', 'b')]],
	);

	for (const options of [
		{ turn: 0 },
		{ turn: 1 },
		{ turn: 3 },
		{ turn: 1.5 },
		{ name: '../outside' },
		{ argv: [] },
		{ argv: ['', 'test'] },
		{ argv: ['node', 'a\0b'] },
	])
		await expect(run(options, chat, at(root))).rejects.toThrow();

	expect(await readdir(root)).not.toContain('.svarness');
});

test.each(['command', 'model'])(
	'ending the session during reconstruction cancels %s capture before writing',
	async (caller) => {
		const root = await project();
		const chat = session(['Fix it', [change('old', 'new')]]);
		const controller = new AbortController();
		const { signal } = controller;

		const pending =
			caller === 'command'
				? run({}, chat, at(root), signal)
				: capture_turn(chat, root, { name: 'fix' }, signal);

		controller.abort();
		await expect(pending).rejects.toBe(signal.reason);
		expect(await readdir(root)).not.toContain('.svarness');
	},
);

test('a reverted change still counts as written, and an undone turn is not saved', async () => {
	const root = await project();

	const reverted = session([
		'Change it',
		[change('old\n', 'new\n', 'reverted')],
	]);

	await expect(run({}, reverted, at(root))).rejects.toThrow(
		'No turn has changed files',
	);

	const later = session(
		['Change it', [change('old\n', 'new\n')]],
		['and again', [change('new\n', 'newer\n', 'reverted')]],
	);

	await writeFile(join(root, 'a.txt'), 'new\n');

	expect((await run({ name: 'x' }, later, at(root))).turn).toBe(1);
});

test('it refuses outside a repository, with no turn that changed files, without the starting text, and for a name that exists', async () => {
	const plain = join(scratch, 'plain');
	await mkdir(plain);

	await expect(
		run({}, session(['x', [change('a', 'b')]]), at(plain)),
	).rejects.toThrow('not in a git repository');

	const root = await project();

	await expect(
		run({}, session(['talk', []]), at(root)),
	).rejects.toThrow('No turn has changed files yet.');

	await expect(
		run(
			{},
			session(['x', [{ ...change('', ''), omitted: true }]]),
			at(root),
		),
	).rejects.toThrow('starting text was not kept');

	expect(
		await readdir(join(root, '.svarness')).catch(() => []),
	).toEqual([]);

	const chat = new Conversation({
		model,
		redact: (text) => text.replaceAll('private', 'hidden'),
	});

	chat.restore(session(['x', [change('old\n', 'new\n')]]).messages);
	const options = { name: 'private' };
	const saved = await run(options, chat, at(root));
	expect(saved.name).toBe('hidden');
	expect(saved.dir).toBe(join('.svarness', 'evals', 'hidden'));
	await expect(run(options, chat, at(root))).rejects.toThrow(
		'hidden already exists',
	);
});

test('it refuses a repository with no commits, and a turn still running', async () => {
	const root = await project(false);

	await expect(
		run({}, session(['x', [change('old\n', 'new\n')]]), at(root)),
	).rejects.toThrow('no commits yet');

	const busy = session(['x', [change('old\n', 'new\n')]]);
	busy.phase = 'replying';

	await expect(run({}, busy, at(root))).rejects.toThrow(
		'Finish the current turn',
	);
});

test('a model can inspect and capture completed edits until it edits in the live reply', async () => {
	const root = await project();
	const argv = ['node', 'private test.js', '--turn 3', '', 'a\\b'];
	const prompt = 'Fix secret';
	await writeFile(join(root, 'secret.txt'), 'not in the receipt');

	const chat = new Conversation({
		writer: memory_writer().writer,
		redact: (text) => text.replace('secret', 'hidden'),
		model: {
			async reply({ on_change }) {
				const saved = await capture_turn(chat, root, {
					name: 'fix',
					turn: 2,
					argv,
				});

				expect(saved).toContain('Check saved, not run.');
				expect(saved).toContain('hidden.txt');
				expect(saved).not.toContain('Fix ');
				expect(saved).not.toContain('secret.txt');
				expect(saved).not.toContain('private');

				const latest = await capture_turn(chat, root, {
					name: 'latest',
				});

				expect(JSON.parse(latest).turn).toBe(3);
				await expect(
					capture_turn(chat, root, { name: 'current', turn: 4 }),
				).rejects.toThrow('Turn 4');

				await on_change!({ path: 'b.txt', contents: 'live edit' });
				expect(replay_turns(chat).split('\n').slice(1)).toEqual([
					'2 · Fix hidden',
					'3 · Follow-up',
				]);
				await expect(
					capture_turn(chat, root, { name: 'mixed', turn: 2 }),
				).rejects.toThrow('already changed files');
			},
		},
	});

	chat.restore(
		session(
			['discussion', []],
			[prompt, [change('mine\n', 'one\n')]],
			['Follow-up', [change('one\n', 'two\n')]],
		).messages,
	);
	await chat.send('Save the case');
	expect(chat.error).toBeUndefined();
	const dir = join(root, '.svarness', 'evals', 'fix');
	expect(
		JSON.parse(await readFile(join(dir, 'case.json'), 'utf8')),
	).toMatchObject({
		prompt,
		checks: [{ name: 'test', argv }],
	});
	expect(await readFile(join(dir, 'start.patch'), 'utf8')).toContain(
		'+mine',
	);
});

test('capture requires an explicit case name and rejects malformed options without echoing them', async () => {
	const root = await project();
	const chat = session(['secret prompt', [change('old', 'new')]]);

	for (const options of [
		{ name: '' },
		{ name: 'private --turn 1' },
		{ name: 'fix', turn: 1.5 },
		{ name: 'fix', argv: [] },
		{ name: 'fix', argv: [' ', 'private'] },
		{ name: 'fix', argv: ['node', 'private\0'] },
	])
		await expect(
			capture_turn(chat, root, options),
		).rejects.not.toThrow('private');

	expect(await readdir(root)).not.toContain('.svarness');
});

test('a name is made from text', () => {
	expect(case_name_of('Fix the Login bug!')).toBe(
		'fix-the-login-bug',
	);
	expect(case_name_of('???')).toBe('case');

	expect(case_name_of('a'.repeat(80)).length).toBeLessThanOrEqual(48);
});

test('it reports only the untracked files copied into start.patch', async () => {
	const root = await project();
	await writeFile(join(root, 'a.txt'), 'new\n');
	const chat = session(['Change it', [change('old\n', 'new\n')]]);

	expect(await run({ name: 'plain' }, chat, at(root))).toMatchObject({
		untracked: [],
		patch: false,
	});

	await writeFile(join(root, '.env'), 'SECRET=1\n');

	expect(
		(await run({ name: 'with-env' }, chat, at(root))).untracked,
	).toEqual(['.env']);
});
