import { transcript_text } from '@svarness/core';
import { expect, test } from 'vite-plus/test';
import { check_files, summarize } from './diagnostics.ts';
import { report_changes } from './report.ts';
import { LspSession } from './session.ts';

const signal = new AbortController().signal;

const paths = [
	'one.ts',
	'App.svelte',
	'two.ts',
	'/work/three.ts',
	'./one.ts',
];

function session() {
	return new LspSession({
		cwd: '/work',
		read_file: async () => '',
		create_client: ({ command }) => ({
			async start() {
				if (command !== 'svelteserver') throw new Error('offline');
			},
			async stop() {},
			open() {},
			async hover() {
				return null;
			},
			async definition() {
				return [];
			},
			async references() {
				return [];
			},
			async document_symbols() {
				return [];
			},
			async diagnostics(uri) {
				if (uri.endsWith('slow.svelte')) return null;

				if (uri.endsWith('bad.svelte')) {
					const point = { line: 0, character: 1 };

					return [
						{
							message: 'type error',
							range: { start: point, end: point },
						},
					];
				}

				return [];
			},
		}),
	});
}

test('an unavailable server counts each path and has one explanation in both reports', async () => {
	const text = await report_changes(
		session(),
		[...paths, 'notes.md'],
		signal,
	);

	const tool = summarize(await check_files(session(), paths));

	expect(text).toContain('4 files · 1 clean · 3 failed');
	expect(tool).toContain(
		'Checked 4 file(s): 0 with diagnostics, 1 clean, 3 failed',
	);

	for (const body of [
		transcript_text({ role: 'assistant', text: text! }),
		tool,
	]) {
		expect(body.match(/offline/g)).toHaveLength(1);
		expect(body).not.toContain('reported earlier');
		expect(body).toContain(
			'/work/one.ts\n/work/two.ts\n/work/three.ts',
		);
		expect(body).toContain('/work/App.svelte: no diagnostics');
		expect(body).not.toContain('notes.md');
	}
});

test('quiet failures still count alongside ordered results and other unavailable servers', async () => {
	const s = session();
	await report_changes(s, ['one.ts'], signal);
	expect(
		await report_changes(s, ['two.ts', 'three.ts'], signal),
	).toBeUndefined();

	const text = await report_changes(
		s,
		['bad.svelte', ...paths, 'x.py', 'slow.svelte'],
		signal,
	);

	expect(text).toContain(
		'7 files · 1 with diagnostics · 1 clean · 4 failed · 1 incomplete',
	);
	expect(text).toMatch(
		/type error[\s\S]+App.svelte: no diagnostics[\s\S]+slow.svelte: validation incomplete/,
	);
	expect(text).toContain(
		'typescript language server is unavailable (reported earlier).\n/work/one.ts\n/work/two.ts\n/work/three.ts',
	);
	expect(text).toContain(
		'python language server is unavailable: offline',
	);
	expect(text).toContain('/work/x.py');
});
