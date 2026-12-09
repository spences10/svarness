import assert from 'node:assert/strict';
import { test } from 'vite-plus/test';
import { nested_ternary_lines } from './ternaries.ts';

const module = 'packages/core/src/example.ts';
const component = 'apps/app/src/lib/components/example.svelte';

test('rejects a ternary inside a ternary, once per chain', () => {
	for (const text of [
		'const a = b ? 1 : c ? 2 : 3;',
		'const a = b ? (c ? 1 : 2) : 3;',
		'const a = (b ? c : d) ? 1 : 2;',
		'const a = b ? 1 : c ? 2 : d ? 3 : 4;',
		'const a = b ? 1 : (c ? 2 : 3) as const;',
	])
		assert.deepEqual(nested_ternary_lines(module, text), [1], text);
	assert.deepEqual(
		nested_ternary_lines(
			component,
			'<script lang="ts">\nconst a = b ? 1 : c ? 2 : 3;</script>',
		),
		[2],
	);
});

test('allows single ternaries, including ones nested in other expressions', () => {
	for (const text of [
		'const a = b ? 1 : 2;',
		'const a = b ? `${c ? "x" : "y"}` : "z";',
		'const a = b ? f(c ? 1 : 2) : 3;',
		'const a = b ? 1 : 2; const d = e ? 3 : 4;',
	])
		assert.deepEqual(nested_ternary_lines(module, text), [], text);
});

test('checks template expressions in components', () => {
	assert.deepEqual(
		nested_ternary_lines(component, '<p>\n{a ? 1 : b ? 2 : 3}</p>'),
		[2],
	);
	assert.deepEqual(
		nested_ternary_lines(
			component,
			'<Hint text={a ? "x" : (b ? "y" : "z")} />',
		),
		[1],
	);
	assert.deepEqual(
		nested_ternary_lines(component, '<p>{a ? 1 : 2}</p>'),
		[],
	);
});
