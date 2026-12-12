import assert from 'node:assert/strict';
import { test } from 'vite-plus/test';
import { in_raw_tag_scope, raw_tag_lines } from './raw-tags.ts';
import { parse_source } from './source.ts';

const page = 'apps/web/src/client/review.svelte';

const lines = (text: string) =>
	raw_tag_lines(parse_source(page, text));

test('components outside primitives/ are in scope, in both apps', () => {
	assert.ok(in_raw_tag_scope(page));
	assert.ok(in_raw_tag_scope('apps/terminal/src/footer.svelte'));
	assert.ok(
		!in_raw_tag_scope('apps/web/src/client/primitives/box.svelte'),
	);
	assert.ok(
		!in_raw_tag_scope('apps/terminal/src/primitives/text.svelte'),
	);
	assert.ok(!in_raw_tag_scope('apps/web/src/client/store.svelte.ts'));
	assert.ok(!in_raw_tag_scope('packages/ui/src/tree.svelte'));
	assert.ok(!in_raw_tag_scope('apps/web/src/server/page.svelte'));
});

test('each raw element is reported at its line, HTML or OpenTUI', () => {
	assert.deepEqual(
		lines(
			'<div>\n\t<span>a</span>\n</div>\n{#if open}<scrollbox\n>x</scrollbox>{/if}\n<svelte:element this={tag} />',
		),
		[1, 2, 4, 6],
	);
});

test('components, snippets and primitives are not raw elements', () => {
	assert.deepEqual(
		lines(
			'<script>import Box from "./box.svelte"; const html = "<div>"; // <p>\n</script>\n<!-- <div> -->\n<Box>{#snippet row()}<Text>a &lt;b&gt; {"<div>"}</Text>{/snippet}</Box>\n<svelte:head></svelte:head>\n<style>div { color: red; }</style>',
		),
		[],
	);
});
