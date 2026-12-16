import assert from 'node:assert/strict';
import {
	copyFileSync,
	mkdirSync,
	mkdtempDisposableSync,
	renameSync,
	writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { pathToFileURL } from 'node:url';
import type {
	ExtensionApi,
	ExtensionContext,
	ExtensionTool,
	ExtensionToolCall,
	FilesChangedHandler,
	ToolCallHandler,
	ToolResultHandler,
} from 'svarness';
import { is, string } from 'valibot';
import architecture from './index.ts';

type Hooks = {
	tool_call: ToolCallHandler;
	tool_result: ToolResultHandler;
	files_changed: FilesChangedHandler;
};

async function workspace(t: TestContext, policy?: string) {
	const dir = mkdtempDisposableSync(join(tmpdir(), 'architecture-'));
	t.after(() => dir.remove());
	const cwd = dir.path;
	let setup = architecture;

	if (policy) {
		const entry = join(cwd, 'index.ts');
		copyFileSync(join(import.meta.dirname, 'index.ts'), entry);
		writeFileSync(join(cwd, 'policy.ts'), policy);
		setup = (await import(pathToFileURL(entry).href)).default;
	}

	const signal = t.signal;
	const notices: string[] = [];
	const hooks: Partial<Hooks> = {};
	const tools = new Map<string, ExtensionTool>();
	// SAFETY: the fixture supplies only the public API used by this extension.
	setup({
		cwd,
		trusted: () => true,
		helpers: { text: (value) => (is(string(), value) ? value : '') },
		register_tool(tool) {
			tools.set(tool.name, tool);
		},
		on<K extends keyof Hooks>(event: K, handler: Hooks[K]) {
			hooks[event] = handler;
		},
	} as ExtensionApi);

	// SAFETY: the hooks use only ui.notify from the context.
	const ctx = {
		cwd,
		signal,
		ui: {
			notify(text) {
				notices.push(text);
			},
		},
	} as ExtensionContext;

	const before = async (call: ExtensionToolCall) => {
		const result = await hooks.tool_call!(call, ctx);

		if (result?.block) return result.reason ?? 'Blocked';
	};

	return {
		cwd,
		notices,
		report: (files: string[]) => hooks.files_changed!({ files }, ctx),
		seed: (path: string, text: string) => {
			const file = join(cwd, path);
			mkdirSync(dirname(file), { recursive: true });
			writeFileSync(file, text);
		},
		before,
		write: (path: string, contents: string) =>
			before({ name: 'write_file', input: { path, contents } }),
		after: async (call: ExtensionToolCall, is_error = false) => {
			const result = { ...call, text: 'output', is_error };

			return (await hooks.tool_result!(result, ctx))?.text;
		},
		lookup: (path: string, topic: string) =>
			tools.get('review_architecture')!.run({ path, topic }, signal),
	};
}

function contains(actual: string | void, expected: string) {
	assert.ok(
		actual?.includes(expected),
		`Expected ${expected} in ${actual ?? 'no response'}`,
	);
}

await test('a standalone copy runs another project’s policy without this repository', async (t) => {
	const { lookup, write } = await workspace(
		t,
		`
		export default () => ({
			lookup: (path, topic) => path + ': ' + topic,
			inspect: (path, propose) => ({ block: propose(null) === 'duplicate', text: 'Reuse the library.' }),
			before_shell: () => () => ({ notes: [], issues: [] }),
			unresolved: () => [],
		});
	`,
	);

	const file = 'src/catalog.py';
	assert.equal(
		(await lookup(file, 'pricing')).text,
		'src/catalog.py: pricing',
	);
	contains(await write(file, 'duplicate'), 'Reuse the library.');
});

const path = 'packages/app/src/queue.ts';

await test('finds a possible owner before writing and stops a duplicate even in a short file', async (t) => {
	const { seed, write, lookup } = await workspace(t);
	const owner = 'packages/rules/src/queue.ts';
	seed(owner, 'export function queue_order() {}');
	seed('packages/app/src/queue/view.ts', '');
	const result = await lookup(path, 'queue order');
	contains(result.text, `${owner}:1 queue_order`);
	contains(result.text, 'queue/');
	contains(await write(path, 'const queue_order = 1;'), owner);
	assert.equal(
		await write(
			path,
			`import { queue_order } from '@svarness/rules';`,
		),
		undefined,
	);
});

await test('removing a blank line cannot get the rejected edit through', async (t) => {
	const { seed, before, write } = await workspace(t);
	const original = `function dispatch() {\n\n${'work();\n'.repeat(99)}}`;
	seed(path, original);
	const add = 'extra();\n}';
	contains(
		await before({
			name: 'edit_file',
			input: { path, old_text: '}', new_text: add },
		}),
		'up from',
	);
	contains(
		await write(
			path,
			original.replace('}', add).replace('\n\n', '\n'),
		),
		'formatting',
	);
	assert.equal(
		await write(path, 'function dispatch() { run_queue(); }'),
		undefined,
	);
});

await test('groups related files at creation, including files created by the same shell call', async (t) => {
	const { seed, before, write, after } = await workspace(t);
	const file = (name: string) => `packages/app/src/queue-${name}.ts`;

	const call = {
		name: 'run_command',
		input: { command: 'generate' },
	};

	await before(call);

	for (const name of ['order', 'view', 'input', 'save', 'restore'])
		seed(file(name), '');
	contains(await after(call, true), 'packages/app/src/queue/');
	contains(await write(file('next'), ''), 'packages/app/src/queue/');
	assert.equal(
		await write('packages/app/src/queue/next.ts', ''),
		undefined,
	);
});

await test('a passing test command cannot clear a generator issue but fixing the layout can', async (t) => {
	const { cwd, notices, report, seed, before, after } =
		await workspace(t);

	const dir = 'packages/i18n/src';

	for (const code of ['de', 'us', 'au', 'gb'])
		seed(`${dir}/region-${code}.ts`, '');

	const generate = {
		name: 'run_command',
		input: { command: 'node generate.mjs' },
	};

	await before(generate);
	seed(`${dir}/region-ca.ts`, '');
	const feedback = await after(generate);
	contains(feedback, 'update the generator');
	contains(feedback, 'output');
	contains(notices[0], `${dir}/region/`);

	const tests = {
		name: 'run_command',
		input: { command: 'node --test' },
	};

	await before(tests);
	contains(await after(tests), `${dir}/region/`);
	assert.equal(notices.length, 1);
	contains(await report(['regions.json']), 'Unresolved');

	await before(generate);
	mkdirSync(join(cwd, dir, 'region'));

	for (const code of ['de', 'us', 'au', 'gb', 'ca']) {
		renameSync(
			join(cwd, dir, `region-${code}.ts`),
			join(cwd, dir, 'region', `${code}.ts`),
		);
	}

	assert.equal(await after(generate), undefined);
	assert.equal(await report(['regions.json']), undefined);
});

await test('points out copied steps even under a different function name', async (t) => {
	const { seed, before, after } = await workspace(t);
	const body = 'consume(message, options, signal);'.repeat(7);
	seed(path, `function first() { ${body} }`);

	const call = {
		name: 'write_file',
		input: {
			path: 'packages/core/src/other.ts',
			contents: `function second() { ${body} }`,
		},
	};

	assert.equal(await before(call), undefined);
	contains(await after(call), `${path}:1`);
});

await test('reports the component line for a copy in the second script', async (t) => {
	const { seed, before, after } = await workspace(t);
	const body = 'send(item, target, state);'.repeat(7);
	const component = 'packages/ui/src/item.svelte';
	seed(
		component,
		`<script module></script>\n<script>\nfunction send_all() { ${body} }\n</script>`,
	);

	const call = {
		name: 'write_file',
		input: { path, contents: `function replay() { ${body} }` },
	};

	await before(call);
	contains(await after(call), `${component}:3`);
});
