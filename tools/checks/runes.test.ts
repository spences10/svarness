import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'vite-plus/test';
import { effect_exempt } from './policy.ts';
import { effect_lines, in_runes_scope } from './runes.ts';

const component = 'apps/app/src/routes/example.svelte';

test('each effect exemption covers an effect in a checked file', () => {
	for (const { path } of effect_exempt) {
		assert.ok(in_runes_scope(path), path);
		const file = new URL(`../../${path}`, import.meta.url);
		const source = readFileSync(file, 'utf8');
		assert.ok(effect_lines(path, source).length, path);
	}
});

test('rejects every way of creating an effect', () => {
	for (const script of [
		'$effect(() => { count += 1; });',
		'$effect.pre(() => {});',
		'const stop = $effect.root(() => {});',
		'const run = $effect; run(() => {});',
	])
		assert.deepEqual(
			effect_lines(component, `<script lang="ts">${script}</script>`),
			[1],
			script,
		);
	assert.deepEqual(
		effect_lines(
			'apps/app/src/lib/client/state.svelte.ts',
			'export const tick = () => $effect(() => {});',
		),
		[1],
	);
});

test('allows effect status queries, markup text and unrelated names', () => {
	for (const text of [
		'<script>const tracked = $effect.tracking();</script>',
		'<script>const waiting = $effect.pending();</script>',
		'<script>const label = "$effect"; state.$effect = 1;</script>',
		'<!-- <script>$effect(() => {});</script> --><p>$effect</p>',
	])
		assert.deepEqual(effect_lines(component, text), [], text);
});

test('reports the line of the effect', () => {
	assert.deepEqual(
		effect_lines(
			component,
			'<script lang="ts">\n\tlet count = 0;\n\t$effect(() => {});\n</script>',
		),
		[3],
	);
});
