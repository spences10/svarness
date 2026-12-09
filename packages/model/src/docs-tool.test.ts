import type {
	AssistantMessage,
	Context,
	ToolCall,
} from '@earendil-works/pi-ai';
import { expect, test } from 'vite-plus/test';
import {
	mkdirSync,
	mkdtempSync,
	symlinkSync,
	writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
	bundled_docs_dir,
	list_docs,
	read_doc,
	run_docs,
} from './docs-tool.ts';
import { bind_model } from './protocol.ts';

const call = (page: unknown): ToolCall => ({
	type: 'toolCall',
	id: 'c1',
	name: 'svarness_docs',
	arguments: { page } as ToolCall['arguments'],
});

const text = (r: ReturnType<typeof run_docs>) =>
	r.content[0].type === 'text' ? r.content[0].text : '';

function fixture() {
	const root = mkdtempSync(join(tmpdir(), 'svarness-docs-'));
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

test('refuses names outside the docs directory', () => {
	const { dir } = fixture();

	for (const page of [
		'../secret',
		'../secret.md',
		'/etc/passwd',
		'..',
		'sub/page',
		'link',
		'notes',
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
	expect(
		run_docs({ ...call(''), arguments: {} } as ToolCall, dir).isError,
	).toBe(true);
	expect(run_docs(call(''), undefined).isError).toBe(true);
});

test('the model offers the docs tool and capabilities only with a summary', async () => {
	const usage = {
		input: 0,
		output: 0,
		cacheRead: 0,
		cacheWrite: 0,
		totalTokens: 0,
		cost: {
			input: 0,
			output: 0,
			cacheRead: 0,
			cacheWrite: 0,
			total: 0,
		},
	};

	const answer: AssistantMessage = {
		role: 'assistant',
		api: 'openai-responses',
		provider: 'openai',
		model: 'test',
		content: [{ type: 'text', text: 'Done.' }],
		stopReason: 'stop',
		timestamp: 0,
		usage,
	};

	const info = {
		api: 'openai-responses',
		provider: 'openai',
		id: 'test',
	} as const;

	const ask = async (capabilities?: string) => {
		const seen: Context[] = [];
		await bind_model(
			async (build) => (seen.push(build(info)), answer),
			undefined,
			capabilities,
		).reply({
			messages: [],
			signal: new AbortController().signal,
			on_event: () => {},
		});

		return seen[0];
	};

	const without = await ask();
	expect(without.tools).toBeUndefined();
	expect(without.systemPrompt).not.toContain('svarness_docs');
	const withit = await ask('CAPABILITIES-NOTE.');
	expect(withit.tools?.map((t) => t.name)).toEqual(['svarness_docs']);
	expect(withit.systemPrompt).toContain('CAPABILITIES-NOTE.');
	expect(withit.systemPrompt).toContain('svarness_docs');
});
