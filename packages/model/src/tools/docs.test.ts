import { expect, test, vi } from 'vite-plus/test';
import {
	mkdirSync,
	readdirSync,
	symlinkSync,
	writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { scratch_dir } from '../test/scratch.ts';
import {
	offered_context,
	tool_call,
	tool_text as text,
} from '../test/tool-reply.ts';
import { bundled_docs_dir, list_docs, run_docs } from './docs.ts';

vi.mock(import('node:fs'), { spy: true });

const call = (page: string | number) =>
	tool_call('c1', 'svarness_docs', { page });

function fixture() {
	const root = scratch_dir('svarness-docs-');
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
	const { pages } = list_docs(dir!);
	expect(pages.length).toBeGreaterThan(10);
	expect(pages.map((p) => p.page)).not.toContain('releases');

	for (const p of pages) expect(p.description).toBeTruthy();
});

function lookup(page: string) {
	const { dir } = fixture();
	vi.mocked(readdirSync).mockClear();
	const result = run_docs(call(page), dir);
	expect(readdirSync).toHaveBeenCalledExactlyOnceWith(dir);

	return result;
}

test('lists only described pages inside the docs directory', () => {
	const result = lookup('');
	expect(result.isError).toBe(false);
	expect(text(result)).toBe('widgets · Widgets: Pin live values.');
});

test.each(['widgets', 'widgets.md'])(
	'reads %s without its front matter',
	(page) => {
		const result = lookup(page);
		expect(result.isError).toBe(false);
		expect(text(result)).toBe('# Widgets\nBody.\n');
	},
);

test.each([
	'../secret',
	'../secret.md',
	'/etc/passwd',
	'..',
	'sub/page',
	'link',
	'notes',
	'missing',
	'WIDGETS',
])('rejects %s and names only available pages', (page) => {
	const result = lookup(page);
	expect(result.isError).toBe(true);
	expect(text(result)).toBe(
		`No docs page "${page}". Pages: widgets.`,
	);
});

test('limits the page body after removing the front matter', () => {
	const { dir } = fixture();
	const body = 'x'.repeat(32_768);
	writeFileSync(
		join(dir, 'long.md'),
		`---\ndescription: Long page.\n---\n${body}extra`,
	);
	expect(text(run_docs(call('long'), dir))).toBe(
		`${body}\n[truncated]`,
	);
});

test('rejects bad arguments and a missing docs directory', () => {
	const { dir } = fixture();
	expect(run_docs(call(5), dir).isError).toBe(true);
	expect(
		run_docs(tool_call('c1', 'svarness_docs', {}), dir).isError,
	).toBe(true);
	expect(run_docs(call(''), undefined).isError).toBe(true);
});

test('the model offers the docs tool and capabilities only with a summary', async () => {
	const without = await offered_context();
	expect(without.tools).toBeUndefined();
	expect(without.systemPrompt).not.toContain('svarness_docs');

	const withit = await offered_context({
		capabilities: 'CAPABILITIES-NOTE.',
	});

	expect(withit.tools?.map((t) => t.name)).toEqual(['svarness_docs']);
	expect(withit.systemPrompt).toContain('CAPABILITIES-NOTE.');
	expect(withit.systemPrompt).toContain('svarness_docs');
});
