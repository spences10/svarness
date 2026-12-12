import assert from 'node:assert/strict';
import { test } from 'vite-plus/test';
import { size_limits } from './policy.ts';
import {
	line_count,
	lowered,
	oversized as measure,
	size_issues,
	type Oversized,
} from './size.ts';
import { parse_source } from './source.ts';

const oversized = (path: string, text: string) =>
	measure(parse_source(path, text));

const file = 'packages/core/src/example.ts';
const body = (lines: number) => '\tvalue += 1;\n'.repeat(lines);

/** A function whose text spans exactly `lines` lines. */
const fn = (name: string, lines: number) =>
	`export function ${name}() {\n${body(lines - 2)}}\n`;

const over = size_limits.block_lines + 1;

const item = (key: string, lines: number): Oversized => ({
	key,
	file: key.split('#')[0] ?? key,
	line: 1,
	lines,
	limit: 100,
	label: 'example',
});

test('counts lines as wc does', () => {
	assert.equal(line_count(''), 0);
	assert.equal(line_count('a\nb\n'), 2);
	assert.equal(line_count('a\nb'), 2);
});

test('a function at the limit passes, one line over fails', () => {
	assert.deepEqual(
		oversized(file, fn('fits', size_limits.block_lines)),
		[],
	);

	assert.deepEqual(oversized(file, `\n${fn('long', over)}`), [
		{
			key: `${file}#long`,
			file,
			line: 2,
			lines: over,
			limit: size_limits.block_lines,
			label: 'long',
		},
	]);
});

test('names arrows, methods, callbacks and nested functions', () => {
	const source = [
		`const arrow = () => {\n${body(over)}};`,
		`const table = {\n\tmethod() {\n${body(over)}\t},\n\tkey: () => {\n${body(over)}\t},\n};`,
		`db.transaction(async () => {\n${body(over)}});`,
		`function outer() {\n\tfunction inner() {\n${body(over)}\t}\n}`,
	].join('\n');

	assert.deepEqual(
		oversized(file, source)
			.filter((found) => found.key !== file)
			.map((found) => found.label),
		[
			'arrow',
			'method',
			'key',
			'transaction callback',
			'outer',
			'outer.inner',
		],
	);
});

test('measures top-level statement blocks', () => {
	const source = `try {\n${body(over)}} catch {}\n`;

	assert.deepEqual(
		oversized(file, source).map((found) => found.label),
		['top-level try'],
	);
});

test('long data is not a long function', () => {
	const source = `export const table = [\n${'\t1,\n'.repeat(over)}];\n`;

	assert.deepEqual(oversized(file, source), []);
});

test('file limits differ for Svelte, and tests are skipped', () => {
	const lines = (count: number) => 'export {};\n'.repeat(count);
	const svelte = `<script lang="ts">\n</script>\n${'<p></p>\n'.repeat(size_limits.svelte_lines)}`;

	assert.deepEqual(
		oversized(file, lines(size_limits.file_lines)),
		[],
	);

	assert.deepEqual(
		oversized(file, lines(size_limits.file_lines + 1)).map(
			(found) => [found.key, found.lines, found.limit],
		),
		[[file, size_limits.file_lines + 1, size_limits.file_lines]],
	);

	assert.deepEqual(
		oversized('apps/app/src/lib/example.svelte', svelte).map(
			(found) => found.limit,
		),
		[size_limits.svelte_lines],
	);

	assert.deepEqual(
		oversized(
			'packages/core/src/example.test.ts',
			lines(size_limits.file_lines + 1) + fn('long', over),
		),
		[],
	);
});

test('measures functions in a Svelte script by file line', () => {
	const source = `<p></p>\n<script lang="ts">\n${fn('long', over)}</script>\n`;

	assert.deepEqual(
		oversized('apps/app/src/lib/example.svelte', source).map(
			(found) => [found.label, found.line],
		),
		[['long', 3]],
	);
});

test('fails what is new, what grew and what shrank', () => {
	const found = [
		item('a.ts', 600),
		item('b.ts#grew', 150),
		item('c.ts#same', 150),
		item('d.ts#shrank', 120),
	];

	const issues = size_issues(found, {
		'b.ts#grew': 149,
		'c.ts#same': 150,
		'd.ts#shrank': 150,
		'e.ts#gone': 150,
	});

	assert.deepEqual(
		issues.map((issue) => issue.file),
		['a.ts', 'b.ts', 'd.ts', 'e.ts'],
	);
	assert.match(issues[0]?.message ?? '', /the limit is 100/);
	assert.match(issues[1]?.message ?? '', /up from 149/);
	assert.match(issues[2]?.message ?? '', /down from 150/);
	assert.match(issues[3]?.message ?? '', /no longer over its limit/);
});

test('lowering never adds or raises an entry', () => {
	const found = [
		item('a.ts', 600),
		item('b.ts#grew', 150),
		item('d.ts#shrank', 120),
	];

	assert.deepEqual(
		lowered(found, {
			'b.ts#grew': 149,
			'd.ts#shrank': 150,
			'e.ts#gone': 150,
		}),
		{ 'b.ts#grew': 149, 'd.ts#shrank': 120 },
	);
});
