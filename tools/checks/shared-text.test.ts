import assert from 'node:assert/strict';
import { test } from 'vite-plus/test';
import { shared_text_findings, text_pieces } from './shared-text.ts';
import { parse_source } from './source.ts';

const texts = (file: string, source: string) =>
	text_pieces(parse_source(file, source)).map((piece) => piece.text);

test('reads string literals and template text from code', () => {
	assert.deepEqual(
		texts(
			'apps/terminal/src/status.ts',
			"const a = 'Review because:';\nconst b = `Continue for another ${n} rounds`;",
		),
		['Review because:', 'Continue for another', 'rounds'].filter(
			(text) => text.length >= 12,
		),
	);
});

test('leaves out imports, type-level strings, names and short text', () => {
	assert.deepEqual(
		texts(
			'apps/web/src/client/store.ts',
			[
				"import { x } from '@svarness/ui/view-chart.svelte';",
				"export * from './somewhere-long.ts';",
				"type Kind = 'a phrase that is long';",
				"const route = '/api/context/long';",
				"const node = 'strong_emphasis';",
				"const short = 'Too short';",
				"const lazy = import('./lazy-module-name.ts');",
			].join('\n'),
		),
		[],
	);
});

test('reads markup text and attribute values, not classes or CSS', () => {
	const source = [
		'<script lang="ts">const label = "Check passed ok";</script>',
		'<p title="Pinned widgets here" class="long class names here">',
		'\tReview\n\tbecause:  now',
		'</p>',
		"{busy ? 'Running check…' : ''}",
		'<style>.x::after { content: "styling text long"; }</style>',
	].join('\n');

	assert.deepEqual(
		new Set(texts('apps/web/src/client/x.svelte', source)),
		new Set([
			'Check passed ok',
			'Pinned widgets here',
			'Review because: now',
			'Running check…',
		]),
	);
});

const piece = (file: string, text: string, line = 1) => ({
	file,
	text,
	line,
});

test('text written in both apps is a finding in each file', () => {
	const found = shared_text_findings(
		[
			piece('apps/terminal/src/status.ts', 'Running check…', 3),
			piece(
				'apps/web/src/client/status-line.svelte',
				'Running check…',
			),
			piece(
				'apps/web/src/client/status-line.svelte',
				'Running check…',
			),
		],
		new Set(),
	);

	assert.deepEqual(
		found.map(({ check, key, file, line }) => ({
			check,
			key,
			file,
			line,
		})),
		[
			{
				check: 'shared_text',
				key: 'Running check…',
				file: 'apps/terminal/src/status.ts',
				line: 3,
			},
			{
				check: 'shared_text',
				key: 'Running check…',
				file: 'apps/web/src/client/status-line.svelte',
				line: 1,
			},
		],
	);
});

test('text in one app only, or exempt, passes', () => {
	assert.deepEqual(
		shared_text_findings(
			[
				piece('apps/web/src/client/a.svelte', 'Only the browser'),
				piece('apps/web/src/client/b.svelte', 'Only the browser'),
				piece('apps/terminal/src/a.ts', 'Said on purpose'),
				piece('apps/web/src/client/a.svelte', 'Said on purpose'),
				piece('packages/view/src/a.ts', 'Shared properly'),
				piece('apps/web/src/client/a.svelte', 'Shared properly'),
			],
			new Set(['Said on purpose']),
		),
		[],
	);
});
