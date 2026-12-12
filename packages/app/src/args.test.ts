import { Conversation } from '@svarness/core';
import { run_check } from '@svarness/local';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test } from 'vite-plus/test';
import { parse_argv, parse_launch } from './args.ts';
import { create_demo, make_changelog, tour } from './demo.ts';

test('live chat starts without a check; --workspace and -- CHECK are optional', () => {
	expect(parse_launch([], '/project')).toEqual({
		kind: 'live',
		cwd: '/project',
		approve: undefined,
		check: undefined,
		extensions: [],
	});
	expect(parse_launch(['--demo'], '/project')).toEqual({
		kind: 'demo',
	});
	expect(
		parse_launch(
			['--workspace', 'repo', '--', 'pnpm', 'test', 'a b.ts'],
			'/project',
		),
	).toEqual({
		kind: 'live',
		cwd: '/project/repo',
		approve: undefined,
		check: ['pnpm', 'test', 'a b.ts'],
		extensions: [],
	});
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

test('/check arguments stay literal without shell expansion', () => {
	expect(parse_argv(`pnpm test "a b.test.ts" '$HOME' ''`)).toEqual([
		'pnpm',
		'test',
		'a b.test.ts',
		'$HOME',
		'',
	]);
	expect(parse_argv('  ')).toEqual([]);
	expect(() => parse_argv('pnpm "check')).toThrow('Unfinished');
});

test('demo recalls a turn, then edits a real file and runs its check', async () => {
	const demo = await create_demo();

	const chat = new Conversation({
		model: demo.model,
		writer: demo.tools.writer,
		checker: (argv, signal) => run_check(demo.cwd, argv, signal),
		check: () => demo.check,
	});

	try {
		await chat.send('hello');
		await chat.send('what did I just ask?');
		expect(chat.messages.at(-1)?.text).toBe(
			'Your previous message was: hello',
		);
		await chat.send('fix the greeting');
		const reply = chat.messages.at(-1)!;
		expect(reply.changes?.map((c) => c.status)).toEqual(['applied']);
		expect(reply.check?.exitCode).toBe(0);
		expect(reply.telemetry?.tools.at(-1)?.is_error).toBe(false);
		expect(
			await readFile(join(demo.cwd, 'greet.ts'), 'utf8'),
		).toContain('Hello, ${name}!');
		expect(chat.phase).toBe('idle');
	} finally {
		chat.dispose();
		await demo.cleanup();
	}
});

test('demo lists the tour on help and tour, and the changelog is over the sidecar limit', async () => {
	const demo = await create_demo();

	const chat = new Conversation({
		model: demo.model,
		writer: demo.tools.writer,
	});

	try {
		expect(demo.welcome).toContain('1. Markdown and components');

		for (const prompt of ['help', 'tour', 'something else']) {
			await chat.send(prompt);
			const text = chat.messages.at(-1)!.text;

			for (const [i, step] of tour.entries())
				expect(text).toContain(`${i + 1}. ${step.title}`);
		}

		await chat.send('make a file called a.md');
		expect(chat.messages.at(-1)!.text).toContain('Created a.md');
		await chat.send('make a file called a.md');
		expect(chat.messages.at(-1)!.text).toContain('No change');
		expect(chat.messages.at(-1)!.telemetry?.tools[0].is_error).toBe(
			true,
		);
		expect(make_changelog().length).toBeGreaterThan(40_000);
		expect(
			(await readFile(join(demo.cwd, 'CHANGELOG.md'), 'utf8')).length,
		).toBeGreaterThan(40_000);
	} finally {
		chat.dispose();
		await demo.cleanup();
	}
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
