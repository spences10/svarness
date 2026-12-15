import { Conversation } from '@svarness/core';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, onTestFinished, test } from 'vite-plus/test';
import { parse_launch, usage } from './args.ts';
import { create_demo, tour } from './demo.ts';

function launch(line: string) {
	return parse_launch(line.split(' '), '/p');
}

test('live chat accepts an optional workspace and repeated extensions', () => {
	expect(parse_launch([], '/project')).toEqual({
		kind: 'live',
		cwd: '/project',
		approve: undefined,
		extensions: [],
	});
	expect(parse_launch(['--demo'], '/project')).toEqual({
		kind: 'demo',
	});
	expect(parse_launch(['--workspace', 'repo'], '/project')).toEqual({
		kind: 'live',
		cwd: '/project/repo',
		approve: undefined,
		extensions: [],
	});
	expect(launch('-e one.ts --extension two.ts')).toMatchObject({
		extensions: ['one.ts', 'two.ts'],
	});
});

test('a positional prompt starts live chat and -- makes options literal', () => {
	expect(parse_launch(['explain', 'a.ts'], '/p')).toEqual({
		kind: 'live',
		cwd: '/p',
		extensions: [],
		prompt: 'explain a.ts',
	});
	expect(launch('-- --help and -v')).toMatchObject({
		prompt: '--help and -v',
	});
});

test('model and thinking overrides work with a one-shot prompt', () => {
	expect(
		launch(
			'-p check changes --model provider/org/model --thinking xhigh --no-session',
		),
	).toMatchObject({
		kind: 'live',
		prompt: 'check changes',
		print: true,
		model: 'provider/org/model',
		thinking: 'xhigh',
		no_session: true,
	});
});

test('print accepts stdin later and either output format implies print', () => {
	expect(launch('--print')).toMatchObject({ print: true });

	for (const mode of ['json', 'text'])
		expect(launch(`--mode ${mode}`)).toMatchObject({
			mode,
			print: true,
		});
});

test('resume opens a picker without an id and can print with one', () => {
	expect(parse_launch(['-r', '--approve'], '/p')).toMatchObject({
		resume: true,
		approve: true,
	});
	expect(
		launch('--resume 123 --model a/b --thinking off -p continue'),
	).toMatchObject({
		resume: '123',
		model: 'a/b',
		thinking: 'off',
		print: true,
		prompt: 'continue',
	});
});

test.each([
	['--version', 'version'],
	['-v', 'version'],
	['--list-models', 'list-models'],
	['--smoke', 'smoke'],
	['--help', 'help'],
])('%s runs without opening chat', (arg, kind) => {
	expect(launch(`--workspace /repo ${arg}`)).toEqual({ kind });
});

test('help describes prompts, print and resume without exposing smoke', () => {
	expect(usage).toContain('[prompt');
	expect(usage).toContain('--mode text|json');
	expect(usage).toContain('--resume [id]');
	expect(usage).not.toContain('--smoke');
});

test.each(['--workspace', '-e', '--model', '--thinking', '--mode'])(
	'%s needs a value and cannot consume the next option',
	(flag) => {
		expect(() => launch(flag)).toThrow('Usage');
		expect(() => launch(`${flag} --print`)).toThrow('Usage');
	},
);

test.each([
	'--ask',
	'--',
	'--model plain',
	'--model provider/',
	'--thinking loud',
	'--mode html',
	'--no-session --resume abc',
	'-r --no-session',
	'-r -- not-an-id',
	'prompt --resume',
	'--print -r',
	'--resume --mode json',
	'--resume --model a/b',
	'--thinking off -r',
	'--resume abc -r',
	'--demo hello',
	'-p --demo',
	'--version --list-models',
	'--list-models hello',
])('rejects invalid launch: %s', (args) => {
	expect(() => launch(args)).toThrow('Usage');
});

test('--approve and --no-approve decide project trust for the run', () => {
	expect(parse_launch(['--approve'], '/p')).toMatchObject({
		approve: true,
	});
	expect(parse_launch(['--no-approve'], '/p')).toMatchObject({
		approve: false,
	});
	expect(parse_launch([], '/p')).toMatchObject({
		approve: undefined,
	});
	expect(() =>
		parse_launch(['--approve', '--no-approve'], '/p'),
	).toThrow('Usage');
});

async function demo_chat() {
	const demo = await create_demo();
	onTestFinished(demo.cleanup);

	const chat = new Conversation({
		model: demo.model,
		writer: demo.tools.writer,
	});

	onTestFinished(() => chat.dispose());

	const read = (path: string) =>
		readFile(join(demo.cwd, path), 'utf8');

	return { chat, read, welcome: demo.welcome };
}

test('demo recalls a turn, then edits a real file', async () => {
	const { chat, read } = await demo_chat();
	await chat.send('hello');
	await chat.send('what did I just ask?');
	expect(chat.messages.at(-1)?.text).toBe(
		'Your previous message was: hello',
	);
	await chat.send('fix the greeting');
	const reply = chat.messages.at(-1)!;
	expect(reply.changes?.map((c) => c.status)).toEqual(['applied']);
	expect(reply.check).toBeUndefined();
	expect(await read('greet.ts')).toContain('Hello, ${name}!');
	expect(chat.phase).toBe('idle');
});

test('demo lists the tour on help and tour, and the changelog is over the sidecar limit', async () => {
	const { chat, read, welcome } = await demo_chat();
	expect(welcome).toContain('1. Markdown and components');

	for (const prompt of ['help', 'tour', 'something else']) {
		await chat.send(prompt);
		const text = chat.messages.at(-1)!.text;

		for (const [i, step] of tour.entries())
			expect(text).toContain(`${i + 1}. ${step.title}`);
	}

	await chat.send('make a file called a.md');
	expect(chat.messages.at(-1)!.text).toContain('Created a.md');
	expect((await read('CHANGELOG.md')).length).toBeGreaterThan(40_000);
});

test('--demo and --help combine with the default --workspace from pnpm run start', () => {
	expect(
		parse_launch(['--workspace', '/repo', '--demo'], '/x'),
	).toEqual({
		kind: 'demo',
	});
	expect(parse_launch(['--workspace', '/repo', '-h'], '/x')).toEqual({
		kind: 'help',
	});
	expect(
		parse_launch(
			['--workspace', '/repo', '--workspace', 'sub'],
			'/x',
		),
	).toMatchObject({ cwd: '/repo/sub' });
});

test('eval hands everything after it on, with no UI', () => {
	expect(
		parse_launch(['eval', 'run', '--model', 'a/b'], '/project'),
	).toEqual({ kind: 'eval', args: ['run', '--model', 'a/b'] });
});
