import assert from 'node:assert/strict';
import {
	copyFileSync,
	mkdirSync,
	mkdtempDisposableSync,
	writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { pathToFileURL } from 'node:url';
import type { ExtensionTool } from 'svarness';
import { is, string } from 'valibot';
import architecture from './index.ts';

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

	const tools = new Map<string, ExtensionTool>();
	let trusted = true;
	setup({
		cwd,
		trusted: () => trusted,
		helpers: { text: (value) => (is(string(), value) ? value : '') },
		register_tool(tool) {
			assert.ok(tool.run);
			tools.set(tool.name, tool);
		},
	});
	assert.deepEqual([...tools.keys()], ['review_architecture']);

	return {
		revoke: () => {
			trusted = false;
		},
		seed: (path: string, text: string) => {
			const file = join(cwd, path);
			mkdirSync(dirname(file), { recursive: true });
			writeFileSync(file, text);
		},
		lookup: (path: string, topic: string) =>
			tools
				.get('review_architecture')!
				.run({ path, topic }, t.signal),
	};
}

await test('a standalone copy runs another project’s policy without this repository', async (t) => {
	const { lookup } = await workspace(
		t,
		`
		export default () => ({
			lookup: (path, topic) => path + ': ' + topic,
		});
	`,
	);

	const file = 'src/catalog.py';
	assert.equal(
		(await lookup(file, 'pricing')).text,
		'src/catalog.py: pricing',
	);
});

const path = 'packages/app/src/queue.ts';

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
	assert.ok(
		(await find()).includes(entry + ':2 registers /find-note'),
	);
});

await test('lookup reports owners, siblings and oversized functions on request', async (t) => {
	const { seed, lookup } = await workspace(t);
	const owner = 'packages/rules/src/queue.ts';
	seed(owner, 'export function queue_order() {}');
	seed('packages/app/src/queue/view.ts', '');
	seed(
		path,
		'function dispatch() {\n' + 'work();\n'.repeat(100) + '}',
	);
	const { text } = await lookup(path, 'queue order');
	assert.ok(text.includes(owner + ':1 queue_order'));
	assert.ok(text.includes('queue/'));
	assert.match(text, /dispatch: 102 lines/);
});

await test('lookup checks project trust again when called', async (t) => {
	const { revoke, lookup } = await workspace(t);
	revoke();
	assert.equal((await lookup(path, 'queue')).is_error, true);
});
