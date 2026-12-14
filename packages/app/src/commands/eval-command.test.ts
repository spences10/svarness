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
	eval_command,
	replay_turns,
} from './eval-command.ts';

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

const at = (workspace: string, title?: string) => ({
	workspace,
	session_title: () =>
		title ? { title, source: 'manual' as const } : undefined,
});

test('it saves the latest turn that changed files and prompts for checks', async () => {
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
		at(root, 'My session'),
	);

	expect(result.text).toContain(
		'Add a check to "checks": [] in case.json',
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
		checks: [],
	});

	// The start is what the turn began with: `one`, the first turn's text.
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

	const { text } = await eval_command('turns', chat);
	const lines = text.split('\n');

	expect(lines).toHaveLength(3);
	expect(lines[1]).toBe('2 · Fix hidden now');
	expect(lines[2]).toStartWith('4 · Next');
	expect(lines[2]).toEndWith('…');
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

	const { text } = await eval_command(
		'save fix --turn 2 -- node --test',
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
	expect(text).toContain('svarness eval verify --case fix');
	expect(text).toContain('1 shell command');
	expect(text).toContain('current HEAD');
	expect(text).toContain('compaction summaries');
	expect(text).toContain('ignored');
	expect(text).not.toContain('private');
	expect(text).not.toContain('Add a check');
});

test('a check is one argv, preserving quoted words and empty arguments without running it or printing it', async () => {
	const root = await project();
	const chat = session(['Fix it', [change('old\n', 'new\n')]]);
	const script = 'require("node:fs").writeFileSync("ran", "private")';

	const { text } = await eval_command(
		`save -- node -e '${script}' -- --turn 2 --flag="a  b" '' '$HOME; *' 'a\\b'`,
		chat,
		at(root),
	);

	const dir = join(root, '.svarness', 'evals', 'fix-it');

	const body = JSON.parse(
		await readFile(join(dir, 'case.json'), 'utf8'),
	);

	expect(body.checks[0].argv).toEqual([
		'node',
		'-e',
		script,
		'--',
		'--turn',
		'2',
		'--flag=a  b',
		'',
		'$HOME; *',
		'a\\b',
	]);
	expect(text).not.toContain('private');
	expect(await readdir(root)).not.toContain('ran');
});

test('bad turn selectors and malformed argv never fall back to saving the latest change', async () => {
	const root = await project();

	const chat = session(
		['just talk', []],
		['change', [change('a', 'b')]],
	);

	for (const args of [
		'--turn',
		'--turn 0',
		'--turn 1',
		'--turn 3',
		'--turn 2.0',
		'--turn 2 --turn 2',
		'--',
		'-- "" test',
		'-- node "oops',
		'-- node a\\ b',
		'-- node a\0b',
	])
		await expect(
			eval_command(`save ${args}`, chat, at(root)),
		).rejects.toThrow();

	expect(await readdir(root)).not.toContain('.svarness');
});

test('a reverted change still counts as written, and an undone turn is not saved', async () => {
	const root = await project();

	const reverted = session([
		'Change it',
		[change('old\n', 'new\n', 'reverted')],
	]);

	await expect(
		eval_command('save', reverted, at(root)),
	).rejects.toThrow('No turn has changed files');

	const later = session(
		['Change it', [change('old\n', 'new\n')]],
		['and again', [change('new\n', 'newer\n', 'reverted')]],
	);

	await writeFile(join(root, 'a.txt'), 'new\n');

	expect(
		(await eval_command('save x', later, at(root))).text,
	).toContain('turn 1');
});

test('it refuses outside a repository, with no turn that changed files, over a change too large to keep, and for a name that exists', async () => {
	const plain = join(scratch, 'plain');
	await mkdir(plain);

	await expect(
		eval_command(
			'save',
			session(['x', [change('a', 'b')]]),
			at(plain),
		),
	).rejects.toThrow('not in a git repository');

	const root = await project();

	await expect(
		eval_command('save', session(['talk', []]), at(root)),
	).rejects.toThrow('No turn has changed files yet.');

	await expect(
		eval_command(
			'save',
			session(['x', [{ ...change('', ''), omitted: true }]]),
			at(root),
		),
	).rejects.toThrow('256 KiB');

	// Nothing was written by the refusals.
	expect(
		await readdir(join(root, '.svarness')).catch(() => []),
	).toEqual([]);

	const chat = session(['x', [change('old\n', 'new\n')]]);
	await eval_command('save once', chat, at(root));

	await expect(
		eval_command('save once', chat, at(root)),
	).rejects.toThrow('already exists');
});

test('it refuses a repository with no commits, and a turn still running', async () => {
	const root = await project(false);

	await expect(
		eval_command(
			'save',
			session(['x', [change('old\n', 'new\n')]]),
			at(root),
		),
	).rejects.toThrow('no commits yet');

	const busy = session(['x', [change('old\n', 'new\n')]]);
	busy.phase = 'replying';

	await expect(eval_command('save', busy, at(root))).rejects.toThrow(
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
				await expect(
					capture_turn(chat, root, { name: 'latest' }),
				).resolves.toContain('turn 3,');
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

test('other arguments get the usage', async () => {
	const root = await project();

	for (const args of ['', 'list', 'save two words'])
		expect(
			(
				await eval_command(
					args,
					session(['x', [change('a', 'b')]]),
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
		(await eval_command('save plain', chat, at(root))).text,
	).not.toContain('Untracked files');

	await writeFile(join(root, '.env'), 'SECRET=1\n');

	expect(
		(await eval_command('save with-env', chat, at(root))).text,
	).toContain('Untracked files copied into start.patch: .env.');
});
