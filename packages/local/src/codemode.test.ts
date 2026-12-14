import { expect, test } from 'vite-plus/test';
import { rejects } from 'node:assert/strict';
import type { ExtraTool } from '@svarness/domain';
import { run_codemode } from './codemode.ts';
import { setTimeout as sleep } from 'node:timers/promises';

const signal = new AbortController().signal;

const files = {
	read: async () => 'text',
	list: async () => 'a\nb',
};

const echo: ExtraTool = {
	name: 'mcp__srv__echo',
	description: 'Echo the word.',
	parameters: {
		type: 'object',
		properties: { word: { type: 'string' } },
	},
	codemode: 'only',
	run: async (args) =>
		args.word === 'fail'
			? { text: 'no such word', is_error: true }
			: { text: `said ${JSON.stringify(args.word)}` },
};

test('a script calls extension tools by name and finds them in ALL_TOOLS', async () => {
	const output = await run_codemode(
		files,
		`const said = await tools.mcp__srv__echo({word: 'hi'});
		return {said, names: ALL_TOOLS.map((t) => t.name), declared: await describeTool('mcp__srv__echo')};`,
		signal,
		[echo],
	);

	const value = JSON.parse(output);

	expect(value.said).toBe('said "hi"');
	expect(value.names).toEqual(['read', 'list', 'mcp__srv__echo']);
	expect(value.declared).toContain('Echo the word.');
	expect(value.declared).toContain('word?: string');
});

test('a tool error rejects in the script with its text', async () => {
	const output = await run_codemode(
		files,
		`try { await tools.mcp__srv__echo({word: 'fail'}) } catch (e) { return e.message }`,
		signal,
		[echo],
	);

	expect(output).toBe('no such word');
	await rejects(
		run_codemode(files, 'await tools.mcp__srv__echo(1)', signal, [
			echo,
		]),
		{ message: /Pass one object of arguments/ },
	);
});

test('an image in a result reaches the script as a placeholder line', async () => {
	const shot: ExtraTool = {
		...echo,
		run: async () => ({
			text: 'a chart',
			images: [{ data: 'abc', mime: 'image/png' }],
		}),
	};

	expect(
		await run_codemode(
			files,
			'return await tools.mcp__srv__echo({})',
			signal,
			[shot],
		),
	).toBe('a chart\n[image image/png: not passed to scripts]');
});

test('without extension tools a script has only read and list', async () => {
	expect(
		await run_codemode(
			files,
			'return [ALL_TOOLS.length, typeof describeTool]',
			signal,
		),
	).toBe('[2,"undefined"]');
});

test('time waiting on an extension tool does not count toward the deadline', async () => {
	const slow: ExtraTool = {
		...echo,
		run: async () => {
			await sleep(2_200);

			return { text: 'done' };
		},
	};

	expect(
		await run_codemode(
			files,
			'return await tools.mcp__srv__echo({})',
			signal,
			[slow],
		),
	).toBe('done');
	await rejects(
		run_codemode(
			files,
			'await tools.mcp__srv__echo({}); while (true) {}',
			signal,
			[slow],
		),
		{ message: /timeout/ },
	);
}, 10_000);
