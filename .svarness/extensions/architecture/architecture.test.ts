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
import type { ExtensionContext, ExtensionTool } from 'svarness';
import type { HookedCall } from '../../../packages/domain/src/contracts.ts';
import { extension_tool_hooks } from '../../../packages/app/src/extensions/tool-hooks.ts';
import { is, string } from 'valibot';
import architecture, { type Hooks } from './index.ts';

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
	setup({
		cwd,
		trusted: () => true,
		helpers: { text: (value) => (is(string(), value) ? value : '') },
		register_tool(tool) {
			assert.ok(tool.run);
			tools.set(tool.name, tool);
		},
		on(event, handler) {
			hooks[event] = handler;
		},
	});

	// SAFETY: the architecture hooks use only cancellation and notifications.
	const ctx = {
		signal,
		ui: {
			notify(text: string) {
				notices.push(text);
			},
		},
	} as ExtensionContext;

	const pipeline = extension_tool_hooks(
		[
			{
				file: 'architecture',
				calls: [hooks.tool_call!],
				results: [hooks.tool_result!],
			},
		],
		async () => {},
		() => ctx,
	);

	const before = (call: HookedCall) => pipeline.before!(call, signal);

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
		after: (call: HookedCall, is_error = false) =>
			pipeline.after!(call, { text: 'output', is_error }, signal),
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

await test('identical concurrent commands keep separate reports through cloned hook inputs', async (t) => {
	const { before, after } = await workspace(
		t,
		`
		export default () => {
			let count = 0;
			return {
				before_shell() {
					const note = 'Review ' + ++count;
					return () => ({ notes: [note], issues: [] });
				},
			};
		};
	`,
	);

	const input = { command: 'generate' };
	const first = { name: 'run_command', input };
	const second = { ...first };
	await Promise.all([before(first), before(second)]);
	contains(await after(second), 'Review 2');
	contains(await after(first), 'Review 1');
	assert.equal(await after(first), undefined);
});

const path = 'packages/app/src/queue.ts';

await test('file and shell edits use the same extension policy and mixed changes only advise', async (t) => {
	const { seed, write, before, after, report } = await workspace(t);
	const entry = 'extensions/notes/src/index.ts';
	const manifest = 'extensions/notes/package.json';
	seed(manifest, JSON.stringify({ name: 'note-tools' }));
	contains(
		await write(entry, "import '@svarness/core';"),
		'public svarness',
	);
	contains(await write(path, "import 'note-tools';"), 'independent');
	contains(
		await write(
			manifest,
			JSON.stringify({
				name: 'note-tools',
				devDependencies: { svarness: 'workspace:*' },
			}),
		),
		'workspace dependencies',
	);
	const ok = "import type { HarnessApi } from 'svarness';";
	assert.equal(await write(entry, ok), undefined);
	assert.equal(await report([entry]), undefined);
	contains(await report([entry, path]), 'Host and extension changes');

	const command = {
		name: 'run_command',
		input: { command: 'generate' },
	};

	await before(command);
	seed(path, 'export {};');
	seed(entry, "import '../../../packages/domain';");
	const result = await after(command);
	contains(result, 'inside their package');
	contains(result, 'Host and extension changes');
	seed(entry, ok);
	assert.equal(await report([entry]), undefined);
});

await test('owner lookup finds literal extension commands without guessing from names or examples', async (t) => {
	const { seed, lookup } = await workspace(t);

	const find = async () =>
		(await lookup(path, '/find-note completion')).text;

	assert.doesNotMatch(await find(), /registers/);
	const entry = 'extensions/notes/src/index.ts';
	const call = "api.register_command({ name: 'find-note', run });";
	seed('extensions/notes/src/index.test.ts', call);
	seed(
		entry,
		'// ' + call + '\napi.register_command({ ...metadata, run });',
	);
	assert.doesNotMatch(await find(), /registers/);
	seed(entry, '\n' + call);
	contains(await find(), entry + ':2 registers /find-note');
});

await test('finds a possible owner before writing and stops a duplicate even in a short file', async (t) => {
	const { seed, write, lookup, before } = await workspace(t);
	const owner = 'packages/rules/src/queue.ts';
	seed(owner, 'export function queue_order() {}');
	seed('packages/app/src/queue/view.ts', '');
	const result = await lookup(path, 'queue order');
	contains(result.text, `${owner}:1 queue_order`);
	contains(result.text, 'queue/');
	contains(await write(path, 'const queue_order = 1;'), owner);
	seed(path, 'const order = 0;');
	contains(
		await before({
			name: 'edit_file',
			input: {
				path,
				edits: [
					{ old_text: 'order', new_text: 'queue_order' },
					{ old_text: '0', new_text: '1' },
				],
			},
		}),
		owner,
	);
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

await test('only new host copies of extension behaviour get a review note', async (t) => {
	const { seed, before, after, notices } = await workspace(t);
	const entry = 'extensions/notes/src/filter.ts';
	const body = 'accept(item, query, options);'.repeat(7);
	const api = 'export type Filter = (query: string) => boolean;';
	const copy = api + '\nfunction search() { ' + body + ' }';

	async function change(file: string, text: string) {
		const call = {
			name: 'run_command',
			input: { command: 'generate' },
		};

		await before(call);
		seed(file, text);

		return after(call);
	}

	assert.equal(await change(path, copy), undefined);
	seed('extensions/notes/package.json', '{"name":"note-tools"}');
	const feature = 'function filter() { ' + body + ' }';
	assert.equal(await change(entry, feature), undefined);
	seed(path, '');
	assert.equal(await change(path, api), undefined);
	const note = await change(path, copy);
	contains(note, path + ':2');
	contains(note, entry + ':1');
	assert.deepEqual(notices, []);
	assert.equal(await change(path, '\n' + copy), undefined);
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
