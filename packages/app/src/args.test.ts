import { Conversation } from '@svarness/core';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, onTestFinished, test } from 'vite-plus/test';
import { parse_launch } from './args.ts';
import { create_demo, tour } from './demo.ts';

test('live chat accepts an optional --workspace but no trailing command', () => {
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
	expect(() =>
		parse_launch(['--', 'pnpm', 'test'], '/project'),
	).toThrow('Usage');
	expect(() => parse_launch(['--ask'], '/project')).toThrow('Usage');
	expect(() => parse_launch(['a.ts'], '/project')).toThrow('Usage');
	expect(() => parse_launch(['--'], '/project')).toThrow('Usage');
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
