import assert from 'node:assert/strict';
import { test } from 'bun:test';
import { button_lines, in_composer_scope } from './buttons.ts';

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
