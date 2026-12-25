import type { Metrics, Writes } from '@svarness/codemode';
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

test('a script calls extension tools by dotted path and finds them in ALL_TOOLS', async () => {
	const output = await run_codemode(
		files,
		`const said = await tools.extensions.demo_box__echo({word: 'hi'});
		return {said, names: ALL_TOOLS.map((t) => t.name).sort(), declared: await describe_tool('extensions.demo_box__echo')};`,
		signal,
		[echo],
	);

	const value = JSON.parse(output);

	expect(value.said).toBe('said "hi"');
	expect(value.names).toEqual([
		'extensions.demo_box__echo',
		'workspace.list',
		'workspace.read',
	]);
	expect(value.declared).toContain('Echo the word.');
	expect(value.declared).toContain('word?: string');
});

test('scripts reach tools only by dotted path, with no flat name', async () => {
	const output = await run_codemode(
		files,
		`return {
			top: Object.keys(tools).sort(),
			workspace: Object.keys(tools.workspace).sort(),
			extensions: Object.keys(tools.extensions).sort(),
			flat: ['read', 'list', 'demo_box__echo'].filter((name) => name in tools),
		};`,
		signal,
		[echo],
	);

	expect(JSON.parse(output)).toEqual({
		top: ['extensions', 'workspace'],
		workspace: ['list', 'read'],
		extensions: ['demo_box__echo'],
		flat: [],
	});
});

test('a tool error rejects in the script with its text', async () => {
	const output = await run_codemode(
		files,
		`try { await tools.extensions.demo_box__echo({word: 'fail'}) } catch (e) { return e.message }`,
		signal,
		[echo],
	);

	expect(output).toBe('no such word');
	await rejects(
		run_codemode(
			files,
			'await tools.extensions.demo_box__echo(1)',
			signal,
			[echo],
		),
		{
			message:
				/Pass one object of arguments to tools\.extensions\.demo_box__echo/,
		},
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
			'return await tools.extensions.demo_box__echo({})',
			signal,
			[shot],
		),
	).toBe(
		"a chart\n[image image/png: shown with the script's result]",
	);
});

test('without extension tools a script has only workspace read and list', async () => {
	expect(
		await run_codemode(
			files,
			'return [ALL_TOOLS.length, ALL_TOOLS.map((t) => t.name).sort(), typeof describe_tool, ["read", "list"].filter((name) => name in tools)]',
			signal,
		),
	).toBe('[2,["workspace.list","workspace.read"],"function",[]]');
});

test('a tool that returns data hands the script the data, not its text', async () => {
	const structured: ExtraTool = {
		...echo,
		run: async (args) => ({
			text: `said ${JSON.stringify(args.word)}`,
			data: { word: args.word, size: 2 },
		}),
	};

	expect(
		await run_codemode(
			files,
			`const said = await tools.extensions.demo_box__echo({word: 'hi'});
			return [typeof said, said.word, said.size];`,
			signal,
			[structured],
		),
	).toBe('["object","hi",2]');
});

test('a failing tool still rejects with its text', async () => {
	const structured: ExtraTool = {
		...echo,
		run: async () => ({
			text: 'no such word',
			is_error: true,
			data: {},
		}),
	};

	await rejects(
		run_codemode(
			files,
			'await tools.extensions.demo_box__echo({})',
			signal,
			[structured],
		),
		{ message: /no such word/ },
	);
});

test('env.store reaches the script and its writes come back through commit', async () => {
	const writes: Writes[] = [];

	const output = await run_codemode(
		files,
		`const seen = load('count');
		store('count', seen + 1);
		store('gone', undefined);
		return load('count');`,
		signal,
		[],
		undefined,
		{ store: { count: 1, gone: 'x' }, commit: (w) => writes.push(w) },
	);

	expect(output).toBe('2');
	expect(writes).toEqual([{ set: { count: 2 }, delete: ['gone'] }]);
});

test('env.metrics reports every run, including one that failed', async () => {
	const seen: Metrics[] = [];

	await run_codemode(files, 'return 1', signal, [], undefined, {
		metrics: (metrics) => seen.push(metrics),
	});

	await rejects(
		run_codemode(
			files,
			'throw new Error("boom")',
			signal,
			[],
			undefined,
			{ metrics: (metrics) => seen.push(metrics) },
		),
		{ message: /boom/ },
	);

	expect(seen).toHaveLength(2);

	for (const metrics of seen) {
		expect(Number.isFinite(metrics.elapsedMs)).toBe(true);
		expect(Number.isFinite(metrics.toolMs)).toBe(true);
		expect(metrics.reused).toBeTypeOf('boolean');
	}
});

test('env.metrics reports a script the caller cancelled', async () => {
	const seen: Metrics[] = [];
	const abort = new AbortController();
	const timer = setTimeout(() => abort.abort(new Error('stop')), 50);

	await rejects(
		run_codemode(
			files,
			'while (true) {}',
			abort.signal,
			[],
			undefined,
			{ metrics: (metrics) => seen.push(metrics) },
		),
		{ message: /stop/ },
	);
	clearTimeout(timer);

	expect(seen).toHaveLength(1);
});

test('the trace sink reports run metrics for the span', async () => {
	const seen: Metrics[] = [];

	const trace = Object.assign(() => undefined, {
		metrics: (metrics: Metrics) => seen.push(metrics),
	});

	await run_codemode(files, 'return 1', signal, [], trace);
	await rejects(
		run_codemode(files, 'throw new Error("boom")', signal, [], trace),
		{ message: /boom/ },
	);

	expect(seen).toHaveLength(2);
});

test('a later script reuses the warm worker instead of starting one', async () => {
	const seen: Metrics[] = [];

	await run_codemode(files, 'return 1', signal);
	await run_codemode(files, 'return 2', signal, [], undefined, {
		metrics: (metrics) => seen.push(metrics),
	});

	expect(seen[0]?.reused).toBe(true);
});

test('ordinary JavaScript can compute for more than two seconds', async () => {
	const code = `const end = Date.now() + 2100;
		while (Date.now() < end) {}
		return 'done'`;

	expect(await run_codemode(files, code, signal)).toBe('done');
});
