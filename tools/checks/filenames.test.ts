import { test } from 'vite-plus/test';
import assert from 'node:assert/strict';
import { file_name_issues, kebab_file_name } from './filenames.ts';

test('accepts kebab-case names with suffixes', () => {
	for (const name of [
		'index.ts',
		'command-picker.svelte',
		'document.svelte.ts',
		'app.test.ts',
		'sql.d.ts',
		'v2-api.ts',
		'package.json',
	])
		assert.ok(kebab_file_name(name), name);
});

test('rejects other cases and separators', () => {
	for (const name of [
		'CommandPicker.svelte',
		'App.svelte',
		'snake_case.ts',
		'camelCase.ts',
		'Markdown.test.ts',
		'-lead.ts',
	])
		assert.ok(!kebab_file_name(name), name);
});

test('exempts routes, dotfiles, conventional docs and vendored code', () => {
	assert.deepEqual(
		file_name_issues([
			'apps/web/src/routes/+page.svelte',
			'apps/web/src/routes/+server.ts',
			'apps/web/.env.local',
			'packages/ui/README.md',
			'packages/ui/CHANGELOG.md',
			'tools/oxlint/anti-slop/LICENSE',
			'tools/oxlint/anti-slop/UPSTREAM.md',
			'tools/oxlint/anti-slop/rules/noThing.ts',
		]),
		[],
	);
});

test('reports each non-conforming file once, by path', () => {
	assert.deepEqual(
		file_name_issues([
			'apps/terminal/src/App.svelte',
			'apps/terminal/src/app.ts',
		]).map((issue) => issue.file),
		['apps/terminal/src/App.svelte'],
	);
});
