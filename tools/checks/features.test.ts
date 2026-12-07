import assert from 'node:assert/strict';
import { test } from 'bun:test';
import { feature_import_issue } from './features.ts';

const src = 'apps/terminal/src';

// Feature folders in these tests; features/feature.ts is a file.
const is_folder = (path: string) =>
	[`${src}/features/talk`, `${src}/features/review`].includes(path);

test('the app may not import a file inside a feature', () => {
	assert.match(
		feature_import_issue(
			`${src}/app.svelte`,
			`${src}/features/talk/panel.svelte`,
			is_folder,
		) ?? '',
		/through apps\/terminal\/src\/features\/index\.ts/,
	);
});

test('the app may not import a feature folder by its index', () => {
	assert.ok(
		feature_import_issue(
			`${src}/app.svelte`,
			`${src}/features/talk`,
			is_folder,
		),
	);
});

test('one feature may not reach into another', () => {
	assert.ok(
		feature_import_issue(
			`${src}/features/talk/index.ts`,
			`${src}/features/review/panel.svelte`,
			is_folder,
		),
	);
});

test('a feature imports its own files, and the list imports features', () => {
	assert.equal(
		feature_import_issue(
			`${src}/features/talk/index.ts`,
			`${src}/features/talk/panel.svelte`,
			is_folder,
		),
		undefined,
	);

	assert.equal(
		feature_import_issue(
			`${src}/features/index.ts`,
			`${src}/features/talk/index.ts`,
			is_folder,
		),
		undefined,
	);
});

test('shared files beside the list are open to everyone', () => {
	assert.equal(
		feature_import_issue(
			`${src}/app.svelte`,
			`${src}/features/feature`,
			is_folder,
		),
		undefined,
	);
});
