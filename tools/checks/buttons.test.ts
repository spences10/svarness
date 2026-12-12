import assert from 'node:assert/strict';
import { test } from 'vite-plus/test';
import {
	button_lines,
	in_button_key_scope,
	in_composer_scope,
	unnamed_button_lines,
} from './buttons.ts';
import { parse_source } from './source.ts';

const page = 'apps/web/src/client/review.svelte';

const unnamed = (text: string) =>
	unnamed_button_lines(parse_source(page, text));

test('every browser-twin component is in scope for button keys', () => {
	assert.ok(in_button_key_scope(page));
	assert.ok(
		in_button_key_scope(
			'apps/web/src/client/directives/widget-box.svelte',
		),
	);
	assert.ok(
		!in_button_key_scope('apps/web/src/client/store.svelte.ts'),
	);
	assert.ok(!in_button_key_scope('apps/terminal/src/review.svelte'));
});

test('a button without aria-keyshortcuts is reported at its line', () => {
	assert.deepEqual(
		unnamed(
			'<div>\n\t<button type="button">Approve</button>\n</div>\n{#if open}<button\n>x</button>{/if}',
		),
		[2, 4],
	);
	assert.deepEqual(
		unnamed(
			'<button aria-keyshortcuts>Go</button><button aria-keyshortcuts="">Go</button>',
		),
		[1, 1],
	);
});

test('a button naming its key, static or bound, passes', () => {
	assert.deepEqual(
		unnamed(
			'<script>let key = "Enter";</script><button aria-keyshortcuts="Enter">Approve</button><button aria-keyshortcuts={key}>Go</button><p>button</p>',
		),
		[],
	);
});

test('the composer and extension page halves are in scope; other page files are not', () => {
	assert.ok(in_composer_scope('apps/web/src/client/composer.svelte'));
	assert.ok(
		in_composer_scope('apps/web/src/client/extensions/talk/index.ts'),
	);
	assert.ok(!in_composer_scope('apps/web/src/client/review.svelte'));
	assert.ok(!in_composer_scope('apps/terminal/src/composer.ts'));
});

test('each line opening a button is reported, once', () => {
	assert.deepEqual(
		button_lines(
			'<form>\n\t<button type="submit">Go</button>\n</form>\n<button\n>x</button>',
		),
		[2, 4],
	);
	assert.deepEqual(button_lines('<p>no buttons here</p>'), []);
});
