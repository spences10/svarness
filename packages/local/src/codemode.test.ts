import type { ExtraTool } from '@svarness/domain';
import { rejects } from 'node:assert/strict';
import { expect, test } from 'vite-plus/test';
import { run_codemode } from './codemode.ts';

const signal = new AbortController().signal;

const files = {
	read: async () => 'text',
	list: async () => 'a\nb',
};

const echo: ExtraTool = {
	name: 'demo_box__echo',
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
		`const said = await tools.demo_box__echo({word: 'hi'});
		return {said, names: ALL_TOOLS.map((t) => t.name), declared: await describeTool('demo_box__echo')};`,
		signal,
		[echo],
	);

	const value = JSON.parse(output);

	expect(value.said).toBe('said "hi"');
	expect(value.names).toEqual(['read', 'list', 'demo_box__echo']);
	expect(value.declared).toContain('Echo the word.');
	expect(value.declared).toContain('word?: string');
});

test('a tool error rejects in the script with its text', async () => {
	const output = await run_codemode(
		files,
		`try { await tools.demo_box__echo({word: 'fail'}) } catch (e) { return e.message }`,
		signal,
		[echo],
	);

	expect(output).toBe('no such word');
	await rejects(
		run_codemode(files, 'await tools.demo_box__echo(1)', signal, [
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
			'return await tools.demo_box__echo({})',
			signal,
			[shot],
		),
	).toBe(
		"a chart\n[image image/png: shown with the script's result]",
	);
});

test('without extension tools a script has only read and list', async () => {
	expect(
		await run_codemode(
			files,
			'return [ALL_TOOLS.length, typeof describeTool]',
			signal,
		),
	).toBe('[2,"function"]');
});

test('ordinary JavaScript can compute for more than two seconds', async () => {
	const code = `const end = Date.now() + 2100;
		while (Date.now() < end) {}
		return 'done'`;

	expect(await run_codemode(files, code, signal)).toBe('done');
});
