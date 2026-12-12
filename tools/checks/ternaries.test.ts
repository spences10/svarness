import assert from 'node:assert/strict';
import { test } from 'vite-plus/test';
import { parse_source } from './source.ts';
import { nested_ternary_lines } from './ternaries.ts';

const component = (text: string) =>
	nested_ternary_lines(parse_source('example.svelte', text));

/** Exercise the same expression in TypeScript, a component script and markup. */
function check(expression: string, nested: boolean) {
	const script = `const value = ${expression};`;
	const page = `<script lang="ts">\n${script}\n</script>\n<Hint text={${expression}} />`;
	assert.deepEqual(
		nested_ternary_lines(parse_source('example.ts', script)),
		nested ? [1] : [],
		expression,
	);
	assert.deepEqual(component(page), nested ? [2, 4] : [], expression);
}

test('rejects nested ternaries through wrappers, once per chain', () => {
	for (const expression of [
		'b ? 1 : c ? 2 : 3',
		'b ? (c ? 1 : 2) : 3',
		'(b ? c : d) ? 1 : 2',
		'b ? 1 : c ? 2 : d ? 3 : 4',
		'b ? 1 : (c ? 2 : 3) as const',
		'b ? "x" : (c ? "y" : "z") as string',
		'b ? (c ? x : y)! : z',
		'((b ? c : d) satisfies boolean) ? x : y',
		'b ? ((c ? d : e ? x : y)! as string) : (f ? g : h)!',
	])
		check(expression, true);
});

test('allows wrapped single ternaries and ternaries in unrelated expressions', () => {
	for (const expression of [
		'b ? 1 : 2',
		'(b ? 1 : 2)',
		'(b ? "x" : "y") as string',
		'(b ? x : y)!',
		'b ? `${c ? "x" : "y"}` : "z"',
		'b ? f(c ? 1 : 2) : 3',
		'b ? f((c ? x : y) as string)! : z',
	])
		check(expression, false);
});

test('reports outer lines, retaining separate chains on the same line', () => {
	assert.deepEqual(component('<p>\n{a ? 1 :\nb ? 2 : 3}</p>'), [2]);
	assert.deepEqual(
		component(
			'<script>const a = b ? 1 : 2; const d = e ? 3 : 4;</script>{a ? 1 : 2}{b ? 3 : 4}',
		),
		[],
	);
	assert.deepEqual(
		component('{a ? b ? c : d : e}{f ? g : h ? i : j}'),
		[1, 1],
	);
});
