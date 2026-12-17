import {
	mkdirSync,
	mkdtempDisposableSync,
	symlinkSync,
	writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, onTestFinished, test } from 'vite-plus/test';
import { tool_call, tool_reply } from '../test/tool-reply.ts';
import {
	bundled_docs_dir,
	list_docs,
	read_doc,
	run_docs,
} from './docs.ts';

const call = (page: string | number) =>
	tool_call('c1', 'svarness_docs', { page });

const text = (r: ReturnType<typeof run_docs>) =>
	r.content[0].type === 'text' ? r.content[0].text : '';

function fixture() {
	const scratch = mkdtempDisposableSync(
		join(tmpdir(), 'svarness-docs-'),
	);

	onTestFinished(() => scratch.remove());

	const root = scratch.path;
	const dir = join(root, 'docs');
	mkdirSync(dir);
	writeFileSync(
		join(dir, 'widgets.md'),
		'---\ntitle: Widgets\ndescription: Pin live values.\n---\n# Widgets\nBody.\n',
	);
	writeFileSync(
		join(dir, 'notes.md'),
		'---\ntitle: Notes\n---\nPrivate.',
	);
	writeFileSync(
		join(root, 'secret.md'),
		'---\ndescription: x\n---\nSECRET',
	);
	symlinkSync(join(root, 'secret.md'), join(dir, 'link.md'));

	return { root, dir };
}

test('the bundled docs are found from source and have descriptions', () => {
	const dir = bundled_docs_dir();
	expect(dir).toBeDefined();
	const pages = list_docs(dir!);
	expect(pages.length).toBeGreaterThan(10);
	expect(pages.map((p) => p.page)).not.toContain('releases');

	for (const p of pages) expect(p.description).toBeTruthy();
});

test('the docs tool lists and returns the running extension API and sandbox types', () => {
	const dir = bundled_docs_dir();
	expect(text(run_docs(call(''), dir))).toContain('extension-api ·');
	const result = run_docs(call('extension-api'), dir);
	expect(result.isError).toBe(false);
	expect(text(result)).toContain('export type ExtensionApi =');
	expect(text(result)).toContain(
		'export type ExtensionAgentProvider =',
	);
	expect(text(result)).toContain(
		'export type ExtensionMessagingProvider',
	);
	expect(text(result)).toContain(
		'export type ExtensionSandboxProvider =',
	);
	expect(text(result)).toContain('export type ExtensionSession =');
	expect(text(result)).toContain('export type UsageTotals =');
	expect(text(result)).not.toContain('[truncated]');
});

test('lists pages that have a description, with titles', () => {
	const { dir } = fixture();
	const result = run_docs(call(''), dir);
	expect(result.isError).toBe(false);
	expect(text(result)).toContain(
		'widgets · Widgets: Pin live values.',
	);
	expect(text(result)).not.toContain('notes');
});

test('reads a page without its front matter', () => {
	const { dir } = fixture();

	for (const page of ['widgets', 'widgets.md']) {
		const result = run_docs(call(page), dir);
		expect(result.isError).toBe(false);
		expect(text(result)).toBe('# Widgets\nBody.\n');
	}
});

test('reads unlisted Markdown in full but does not treat a page name as a host path', () => {
	const { dir, root } = fixture();
	const body = 'Long page.\n'.repeat(4000);
	writeFileSync(join(dir, 'Long page.md'), body);
	expect(text(run_docs(call('Long page'), dir))).toBe(body);
	expect(read_doc(dir, 'notes')).toBe('Private.');

	for (const page of [
		'../secret',
		'../secret.md',
		join(root, 'secret.md'),
		'..',
		'sub/page',
		'link',
		'missing',
		'WIDGETS',
	]) {
		const result = run_docs(call(page), dir);
		expect(result.isError).toBe(true);
		expect(text(result)).not.toContain('SECRET');
	}

	expect(read_doc(dir, '../secret')).toBeUndefined();
	expect(read_doc(dir, 'link')).toBeUndefined();
});

test('rejects bad arguments and a missing docs directory', () => {
	const { dir } = fixture();
	expect(run_docs(call(5), dir).isError).toBe(true);
	expect(run_docs({ ...call(''), arguments: {} }, dir).isError).toBe(
		true,
	);
	expect(run_docs(call(''), undefined).isError).toBe(true);
});

test('the model offers the docs tool and capabilities only with a summary', async () => {
	const ask = async (capabilities?: string) => {
		const { requests } = await tool_reply('Done.', { capabilities });

		return requests[0];
	};

	const without = await ask();
	expect(without.tools).toBeUndefined();
	expect(without.systemPrompt).not.toContain('svarness_docs');
	expect(without.systemPrompt).not.toContain('software-factories');
	const withit = await ask('CAPABILITIES-NOTE.');
	expect(withit.tools?.map((t) => t.name)).toEqual(['svarness_docs']);
	expect(withit.systemPrompt).toContain('CAPABILITIES-NOTE.');
	expect(withit.systemPrompt).toContain(
		'"software-factories" with svarness_docs',
	);

	const guide = run_docs(
		call('software-factories'),
		bundled_docs_dir(),
	);

	expect(text(guide)).toContain('# Software factories');
});
