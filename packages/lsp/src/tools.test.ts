import type { JsonObject } from '@svarness/core';
import { expect, test } from 'vite-plus/test';
import { StartError, type LspClientLike } from './client.ts';
import type { Diagnostic } from './protocol.ts';
import { report_changes } from './report.ts';
import { LspSession } from './session.ts';
import { lsp_tools } from './tools.ts';

const range = {
	start: { line: 2, character: 4 },
	end: { line: 2, character: 6 },
};

type Fake = LspClientLike & {
	started: number;
	stopped: number;
	opened: Map<string, string>;
};

// A client that answers from `diagnostics`, keyed by the document's text.
function fake_client(
	diagnostics: (text: string) => Diagnostic[] | null,
	start: () => Promise<void> = async () => {},
): Fake {
	const fake: Fake = {
		started: 0,
		stopped: 0,
		opened: new Map(),
		async start() {
			fake.started++;
			await start();
		},
		async stop() {
			fake.stopped++;
		},
		open: (uri, text) => void fake.opened.set(uri, text),
		hover: async () => ({
			contents: 'T',
		}),
		definition: async () => [{ uri: 'file:///w/a.ts', range }],
		references: async () => [],
		document_symbols: async () => [
			{ name: 'f', kind: 12, range, children: [] },
		],
		diagnostics: async (uri) =>
			diagnostics(fake.opened.get(uri) ?? ''),
	};

	return fake;
}

// ERROR: one diagnostic. SILENT: nothing arrives. Anything else: clean.
function by_text(text: string): Diagnostic[] | null {
	if (text.includes('ERROR'))
		return [{ range, severity: 1, message: 'bad', source: 'ts' }];

	return text.includes('SILENT') ? null : [];
}

function session(
	files: Record<string, string>,
	client = fake_client(by_text),
) {
	const created: string[] = [];

	const s = new LspSession({
		cwd: '/w',
		create_client: (options) => {
			created.push(options.command);

			return client;
		},
		read_file: async (path) => {
			const text = files[path];

			if (text === undefined) throw new Error(`no ${path}`);

			return text;
		},
	});

	return { s, client, created };
}

const run = (s: LspSession, name: string, args: JsonObject) =>
	lsp_tools(s)
		.find((t) => t.name === name)!
		.run(args, new AbortController().signal);

test('a file with an empty list is clean, with an error is reported', async () => {
	const { s } = session({ '/w/a.ts': 'ok', '/w/b.ts': 'ERROR' });

	const result = await run(s, 'lsp_diagnostics', {
		files: ['a.ts', 'b.ts'],
	});

	expect(result.text).toContain('1 with diagnostics, 1 clean');
	expect(result.text).toContain('/w/a.ts: no diagnostics');
	expect(result.text).toContain('3:5 error [ts]: bad');
});

test('nothing in time is incomplete and never a pass', async () => {
	const { s } = session({ '/w/a.ts': 'SILENT' });

	const { text } = await run(s, 'lsp_diagnostics', {
		files: ['a.ts'],
	});

	expect(text).toContain('1 incomplete (not validated)');
	expect(text).toContain('This is not a clean result');
	expect(text).not.toContain(': no diagnostics');
	expect(text).not.toContain('0 with diagnostics, 1 clean');
});

test('navigation tools answer with positions and names', async () => {
	const { s } = session({ '/w/a.ts': 'x' });
	const at = { file: 'a.ts', line: 0, character: 0 };

	expect((await run(s, 'lsp_hover', at)).text).toBe('T');
	expect((await run(s, 'lsp_definition', at)).text).toBe(
		'/w/a.ts:3:5',
	);
	expect((await run(s, 'lsp_references', at)).text).toBe(
		'No references found.',
	);
	expect(
		(await run(s, 'lsp_document_symbols', { file: 'a.ts' })).text,
	).toBe('/w/a.ts: 1 top-level symbol(s)\n  function f @ 3:5');
});

test('bad arguments are an error naming the tool', async () => {
	const { s } = session({});
	const result = await run(s, 'lsp_hover', { file: 'a.ts' });

	expect(result.is_error).toBe(true);
	expect(result.text).toContain('Invalid lsp_hover arguments');
});

test('a file with no server, or outside the workspace, is an error', async () => {
	const { s, created } = session({});

	expect(
		(
			await run(s, 'lsp_hover', {
				file: 'a.txt',
				line: 0,
				character: 0,
			})
		).text,
	).toContain('No language server is set up');
	expect(
		(await run(s, 'lsp_document_symbols', { file: '/etc/x.ts' }))
			.text,
	).toContain('outside the workspace');
	expect(created).toEqual([]);
});

test('one server per language starts once and stops with the session', async () => {
	const { s, client, created } = session({
		'/w/a.ts': 'a',
		'/w/b.ts': 'b',
		'/w/c.svelte': 'c',
	});

	await run(s, 'lsp_diagnostics', {
		files: ['a.ts', 'b.ts', 'c.svelte'],
	});
	await run(s, 'lsp_document_symbols', { file: 'a.ts' });
	expect(created.sort()).toEqual([
		'svelteserver',
		'typescript-language-server',
	]);
	expect(client.started).toBe(2);
	await s.stop();
	expect(client.stopped).toBe(2);
});

test('a missing server is reported once, with how to install it', async () => {
	const { s, created } = session(
		{ '/w/a.ts': 'a' },
		fake_client(
			() => [],
			async () => {
				throw new StartError('spawn', 'ENOENT');
			},
		),
	);

	const first = await run(s, 'lsp_document_symbols', {
		file: 'a.ts',
	});

	const second = await run(s, 'lsp_document_symbols', {
		file: 'a.ts',
	});

	expect(first.is_error).toBe(true);
	expect(first.text).toContain(
		'typescript-language-server was not found on PATH',
	);
	expect(first.text).toContain('npm install -g');
	expect(second.text).toContain('reported earlier');
	expect(created).toHaveLength(1);
});

test('the report names changed files that have a server and checks them', async () => {
	const { s } = session({ '/w/a.ts': 'ERROR', '/w/b.ts': 'ok' });

	const text = await report_changes(
		s,
		['a.ts', '/w/b.ts', 'notes.md', 'a.ts'],
		new AbortController().signal,
	);

	expect(text).toContain(
		'Language server diagnostics for the changed files',
	);
	expect(text).toContain('2 files · 1 with diagnostics · 1 clean');
	expect(text).not.toContain('notes.md');
});

test('the report has nothing to say for files without a server', async () => {
	const { s, created } = session({});

	expect(
		await report_changes(
			s,
			['notes.md'],
			new AbortController().signal,
		),
	).toBeUndefined();
	expect(created).toEqual([]);
});

test('the report mentions a missing server once, then stays quiet', async () => {
	const { s } = session(
		{ '/w/a.ts': 'a' },
		fake_client(
			() => [],
			async () => {
				throw new StartError('spawn', 'ENOENT');
			},
		),
	);

	const signal = new AbortController().signal;

	expect(await report_changes(s, ['a.ts'], signal)).toContain(
		'was not found on PATH',
	);
	expect(await report_changes(s, ['a.ts'], signal)).toBeUndefined();
});
