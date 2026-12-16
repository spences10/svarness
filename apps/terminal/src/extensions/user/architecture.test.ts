import { ProjectTrust } from '@svarness/app/trust';
import { Questions } from '@svarness/ask-user';
import type { HookedCall } from '@svarness/domain';
import { open_trust_store } from '@svarness/model';
import {
	copyFileSync,
	mkdirSync,
	renameSync,
	writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect, onTestFinished, test } from 'vite-plus/test';
import { extension_workspace } from '../../test/extensions.ts';
import { load_user_extensions } from './index.ts';

const project = join(import.meta.dirname, '../../../../../.svarness');

async function workspace(config?: string) {
	const { cwd, auth_path } = extension_workspace();
	const folder = join(cwd, '.svarness');
	const entry = 'extensions/architecture/index.ts';
	mkdirSync(dirname(join(folder, entry)), { recursive: true });
	copyFileSync(join(project, entry), join(folder, entry));
	const file = join(folder, 'architecture.ts');

	const original = pathToFileURL(
		join(project, 'architecture.ts'),
	).href;

	writeFileSync(
		file,
		config ?? `export { default } from ${JSON.stringify(original)};`,
	);

	const trust = new ProjectTrust({
		cwd,
		store: open_trust_store(auth_path),
		questions: new Questions(),
		setting: () => 'always',
	});

	const slot = load_user_extensions({ cwd, auth_path, trust });

	onTestFinished(() => slot.found.dispose());
	await slot.ready;
	expect(slot.found.failed).toEqual([]);
	const signal = new AbortController().signal;
	const notices: string[] = [];
	slot.notify = (text) => notices.push(text);

	const before = (call: HookedCall) =>
		slot.hooks.before!(call, signal);

	return {
		cwd,
		notices,
		report: (files: string[]) => slot.report(files, signal),
		seed: (path: string, text: string) => {
			const file = join(cwd, path);
			mkdirSync(dirname(file), { recursive: true });
			writeFileSync(file, text);
		},
		before,
		write: (path: string, contents: string) =>
			before({ name: 'write_file', input: { path, contents } }),
		after: (call: HookedCall, is_error = false) =>
			slot.hooks.after!(call, { text: 'output', is_error }, signal),
		lookup: (path: string, topic: string) =>
			slot.found.tools
				.find((tool) => tool.name === 'review_architecture')!
				.run({ path, topic }, signal),
	};
}

test('a standalone copy runs another project’s policy without this repository', async () => {
	const { lookup, write } = await workspace(`
		export default () => ({
			lookup: (path, topic) => path + ': ' + topic,
			inspect: (path, propose) => ({ block: propose(null) === 'duplicate', text: 'Reuse the library.' }),
			before_shell: () => () => ({ notes: [], issues: [] }),
			unresolved: () => [],
		});
	`);

	const file = 'src/catalog.py';
	expect((await lookup(file, 'pricing')).text).toBe(
		'src/catalog.py: pricing',
	);
	expect(await write(file, 'duplicate')).toContain(
		'Reuse the library.',
	);
});

const path = 'packages/app/src/queue.ts';

test('finds a possible owner before writing and stops a duplicate even in a short file', async () => {
	const { seed, write, lookup } = await workspace();
	const owner = 'packages/rules/src/queue.ts';
	seed(owner, 'export function queue_order() {}');
	seed('packages/app/src/queue/view.ts', '');
	const result = await lookup(path, 'queue order');
	expect(result.text).toContain(`${owner}:1 queue_order`);
	expect(result.text).toContain('queue/');
	expect(await write(path, 'const queue_order = 1;')).toContain(
		owner,
	);
	expect(
		await write(
			path,
			`import { queue_order } from '@svarness/rules';`,
		),
	).toBeUndefined();
});

test('removing a blank line cannot get the rejected edit through', async () => {
	const { seed, before, write } = await workspace();
	const original = `function dispatch() {\n\n${'work();\n'.repeat(99)}}`;
	seed(path, original);
	const add = 'extra();\n}';
	expect(
		await before({
			name: 'edit_file',
			input: { path, old_text: '}', new_text: add },
		}),
	).toContain('up from');
	expect(
		await write(
			path,
			original.replace('}', add).replace('\n\n', '\n'),
		),
	).toContain('formatting');
	expect(
		await write(path, 'function dispatch() { run_queue(); }'),
	).toBeUndefined();
});

test('groups related files at creation, including files created by the same shell call', async () => {
	const { seed, before, write, after } = await workspace();
	const file = (name: string) => `packages/app/src/queue-${name}.ts`;

	const call = {
		name: 'run_command',
		input: { command: 'generate' },
	};

	await before(call);

	for (const name of ['order', 'view', 'input', 'save', 'restore'])
		seed(file(name), '');
	expect(await after(call, true)).toContain(
		'packages/app/src/queue/',
	);
	expect(await write(file('next'), '')).toContain(
		'packages/app/src/queue/',
	);
	expect(
		await write('packages/app/src/queue/next.ts', ''),
	).toBeUndefined();
});

test('a passing test command cannot clear a generator issue but fixing the layout can', async () => {
	const { cwd, notices, report, seed, before, after } =
		await workspace();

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
	expect(feedback).toContain('update the generator');
	expect(feedback).toContain('output');
	expect(notices[0]).toContain(`${dir}/region/`);

	const tests = {
		name: 'run_command',
		input: { command: 'node --test' },
	};

	await before(tests);
	expect(await after(tests)).toContain(`${dir}/region/`);
	expect(notices).toHaveLength(1);
	expect(await report(['regions.json'])).toContain('Unresolved');

	await before(generate);
	mkdirSync(join(cwd, dir, 'region'));

	for (const code of ['de', 'us', 'au', 'gb', 'ca']) {
		renameSync(
			join(cwd, dir, `region-${code}.ts`),
			join(cwd, dir, 'region', `${code}.ts`),
		);
	}

	expect(await after(generate)).toBeUndefined();
	expect(await report(['regions.json'])).toBeUndefined();
});

test('points out copied steps even under a different function name', async () => {
	const { seed, before, after } = await workspace();
	const body = 'consume(message, options, signal);'.repeat(7);
	seed(path, `function first() { ${body} }`);

	const call = {
		name: 'write_file',
		input: {
			path: 'packages/core/src/other.ts',
			contents: `function second() { ${body} }`,
		},
	};

	expect(await before(call)).toBeUndefined();
	expect(await after(call)).toContain(`${path}:1`);
});
