import assert from 'node:assert/strict';
import { test } from 'vite-plus/test';
import { in_raw_tag_scope, raw_tag_lines } from './raw-tags.ts';

const page = 'apps/terminal/src/footer.svelte';

test('only terminal components outside primitives/ are in scope', () => {
	assert.ok(in_raw_tag_scope(page));
	assert.ok(!in_raw_tag_scope('apps/web/src/client/review.svelte'));
	assert.ok(
		!in_raw_tag_scope('apps/terminal/src/primitives/text.svelte'),
	);
	assert.ok(!in_raw_tag_scope('apps/terminal/src/store.svelte.ts'));
	assert.ok(
		!in_raw_tag_scope('packages/ui/src/directives/tree.svelte'),
	);
});

test('each raw OpenTUI element is reported at its line', () => {
	assert.deepEqual(
		raw_tag_lines(
			page,
			'<box>\n\t<text>a</text>\n</box>\n{#if open}<scrollbox\n>x</scrollbox>{/if}\n<svelte:element this={tag} />',
		),
		[1, 2, 4, 6],
	);
});

test('components, snippets and primitives are not raw elements', () => {
	assert.deepEqual(
		raw_tag_lines(
			page,
			'<script>import Box from "./box.svelte"; const html = "<div>"; // <p>\n</script>\n<!-- <div> -->\n<Box>{#snippet row()}<Text>a &lt;b&gt; {"<div>"}</Text>{/snippet}</Box>\n<svelte:head></svelte:head>\n<style>div { color: red; }</style>',
		),
		[],
	);
});
