import assert from 'node:assert/strict';
import { test } from 'vite-plus/test';
import {
	in_button_key_scope,
	unnamed_button_lines,
} from './buttons.ts';

const page = 'apps/web/src/client/trace/page.svelte';

test('the dashboard and its components are checked for button keys', () => {
	assert.ok(in_button_key_scope(page));
	assert.ok(
		in_button_key_scope('apps/web/src/dashboard/dashboard.svelte'),
	);
	assert.ok(
		!in_button_key_scope('apps/web/src/client/trace/client.ts'),
	);
	assert.ok(!in_button_key_scope('apps/terminal/src/app.svelte'));
});

test('a button without aria-keyshortcuts is reported at its line', () => {
	assert.deepEqual(
		unnamed_button_lines(
			page,
			'<div>\n\t<button type="button">Pause</button>\n</div>\n{#if open}<button\n>x</button>{/if}',
		),
		[2, 4],
	);
	assert.deepEqual(
		unnamed_button_lines(
			page,
			'<button aria-keyshortcuts>Go</button><button aria-keyshortcuts="">Go</button>',
		),
		[1, 1],
	);
});

test('a button naming its key, static or bound, passes', () => {
	assert.deepEqual(
		unnamed_button_lines(
			page,
			'<script>let key = "Enter";</script><button aria-keyshortcuts="Enter">Go</button><button aria-keyshortcuts={key}>Go</button><p>button</p>',
		),
		[],
	);
});
