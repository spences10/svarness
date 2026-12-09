import assert from 'node:assert/strict';
import { test } from 'vite-plus/test';
import { prefix_group_issues } from './layout.ts';
import { prefix_group_limit } from './policy.ts';

const names = ['abort', 'files', 'scope', 'types', 'daytona', 'host'];

const group = (directory: string, count: number) =>
	names
		.slice(0, count)
		.map((name) => `${directory}/sandbox-${name}.ts`);

test('a group at the limit is reported once, at its first file', () => {
	const issues = prefix_group_issues(
		group('packages/connections/src', prefix_group_limit),
	);

	assert.equal(issues.length, 1);

	assert.equal(
		issues[0]?.file,
		'packages/connections/src/sandbox-abort.ts',
	);

	assert.match(
		issues[0]?.message ?? '',
		/Move them into packages\/connections\/src\/sandbox\//,
	);
});

test('a smaller group passes', () => {
	assert.deepEqual(
		prefix_group_issues(
			group('packages/connections/src', prefix_group_limit - 1),
		),
		[],
	);
});

test('a file and its tests count once', () => {
	const paths = [
		...group('src', prefix_group_limit - 1),
		'src/sandbox-abort.test.ts',
		'src/sandbox-abort.svelte.test.ts',
	];

	assert.deepEqual(prefix_group_issues(paths), []);
});

test('groups are counted per folder', () => {
	const paths = [
		...group('a', prefix_group_limit - 1),
		...group('b', prefix_group_limit - 1),
	];

	assert.deepEqual(prefix_group_issues(paths), []);
});

test('files named after their own folder are left alone', () => {
	assert.deepEqual(
		prefix_group_issues(group('lib/sandbox', prefix_group_limit)),
		[],
	);
});

test('route files and names without a prefix are ignored', () => {
	const paths = [
		'routes/+page.svelte',
		'routes/+page.server.ts',
		'routes/+layout.svelte',
		'routes/+layout.server.ts',
		'routes/+server.ts',
		'src/access.ts',
		'src/audit.ts',
	];

	assert.deepEqual(prefix_group_issues(paths), []);
});
