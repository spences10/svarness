import assert from 'node:assert/strict';
import { test } from 'vite-plus/test';
import { extension_import_issue } from './extensions.ts';

const src = 'apps/terminal/src';

// Extension folders in these tests; extensions/extension.ts is a file.
const is_folder = (path: string) =>
	[`${src}/extensions/talk`, `${src}/extensions/review`].includes(
		path,
	);

test('the app may not import a file inside an extension', () => {
	assert.match(
		extension_import_issue(
			`${src}/app.svelte`,
			`${src}/extensions/talk/panel.svelte`,
			is_folder,
		) ?? '',
		/through apps\/terminal\/src\/extensions\/index\.ts/,
	);
});

test('the app may not import an extension folder by its index', () => {
	assert.ok(
		extension_import_issue(
			`${src}/app.svelte`,
			`${src}/extensions/talk`,
			is_folder,
		),
	);
});

test('one extension may not reach into another', () => {
	assert.ok(
		extension_import_issue(
			`${src}/extensions/talk/index.ts`,
			`${src}/extensions/review/panel.svelte`,
			is_folder,
		),
	);
});

test('an extension imports its own files, and the list imports extensions', () => {
	assert.equal(
		extension_import_issue(
			`${src}/extensions/talk/index.ts`,
			`${src}/extensions/talk/panel.svelte`,
			is_folder,
		),
		undefined,
	);

	assert.equal(
		extension_import_issue(
			`${src}/extensions/index.ts`,
			`${src}/extensions/talk/index.ts`,
			is_folder,
		),
		undefined,
	);
});

test('shared files beside the list are open to everyone', () => {
	assert.equal(
		extension_import_issue(
			`${src}/app.svelte`,
			`${src}/extensions/extension`,
			is_folder,
		),
		undefined,
	);
});
