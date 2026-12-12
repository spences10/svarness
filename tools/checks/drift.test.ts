import assert from 'node:assert/strict';
import { test } from 'vite-plus/test';
import {
	drift_issues,
	lowered_drift,
	recorded_drift,
	type DriftBaseline,
	type DriftFinding,
} from './drift.ts';
import { test_copy_findings, test_windows } from './test-copies.ts';

const finding = (key: string, file = 'a.ts'): DriftFinding => ({
	check: 'shared_text',
	key,
	file,
	line: 1,
	message: `"${key}" is copied.`,
});

const baseline = (
	shared_text: Record<string, number> = {},
): DriftBaseline => ({
	button_keys: {},
	raw_tags: {},
	renderer_only: {},
	test_copies: {},
	shared_text,
	declarations: {},
});

test('a finding the baseline does not list fails, with its advice', () => {
	assert.deepEqual(
		drift_issues([finding('Check passed')], baseline()).map(
			(issue) => issue.message,
		),
		['"Check passed" is copied.'],
	);
});

test('a baselined finding passes', () => {
	assert.deepEqual(
		drift_issues(
			[
				finding('Check passed', 'a.ts'),
				finding('Check passed', 'b.ts'),
			],
			baseline({ 'Check passed': 2 }),
		),
		[],
	);
});

test('a baselined key found in more places fails', () => {
	const issues = drift_issues(
		[
			finding('Check passed', 'a.ts'),
			finding('Check passed', 'b.ts'),
			finding('Check passed', 'c.ts'),
		],
		baseline({ 'Check passed': 2 }),
	);

	assert.equal(issues.length, 3);
	assert.match(issues[0]!.message, /up from 2/);
});

test('a baselined key found in fewer places fails until lowered', () => {
	const issues = drift_issues(
		[finding('Check passed')],
		baseline({ 'Check passed': 2, 'Review because:': 2 }),
	);

	assert.deepEqual(
		issues.map((issue) => issue.message),
		[
			'shared_text "Check passed" is found in 1 places, down from 2. Run `pnpm run check:drift:lower` to record it.',
			'shared_text "Review because:" is found in 0 places, down from 2. Run `pnpm run check:drift:lower` to record it.',
		],
	);
});

test('lowering drops fixed entries, lowers counts and never adds one', () => {
	assert.deepEqual(
		lowered_drift(
			[
				finding('Check passed'),
				finding('Pinned widgets', 'a.ts'),
				finding('Pinned widgets', 'b.ts'),
				finding('Pinned widgets', 'c.ts'),
				finding('New copy'),
			],
			baseline({
				'Check passed': 2,
				'Pinned widgets': 2,
				'Review because:': 2,
			}),
		),
		baseline({ 'Check passed': 1, 'Pinned widgets': 2 }),
	);
});

test('recording sets the raw tag and renderer-only counts and leaves the rest', () => {
	const found: DriftFinding[] = [
		{ ...finding('apps/web/src/client/a.svelte'), check: 'raw_tags' },
		{ ...finding('apps/web/src/client/a.svelte'), check: 'raw_tags' },
		{ ...finding('apps/terminal/src/b.ts'), check: 'renderer_only' },
	];

	assert.deepEqual(
		recorded_drift(found, {
			...baseline({ 'Check passed': 1 }),
			raw_tags: { 'old.svelte': 9 },
		}),
		{
			...baseline({ 'Check passed': 1 }),
			raw_tags: { 'apps/web/src/client/a.svelte': 2 },
			renderer_only: { 'apps/terminal/src/b.ts': 1 },
		},
	);
});

test('a long copy reports once per location; moving it is free but a third copy fails', () => {
	const steps = Array.from({ length: 14 }, (_, i) => `step(${i});`);
	const body = `function setup() { ${steps.join(' ')} }`;

	const copies = (text: string) =>
		test_copy_findings(test_windows('a.test.ts', text));

	const two = copies(`${body}\n${body.replace('setup', 'other')}`);
	assert.deepEqual(
		drift_issues(two, baseline()).map((issue) => issue.line),
		[1, 2],
	);

	const recorded = {
		...baseline(),
		test_copies: Object.fromEntries(two.map((copy) => [copy.key, 2])),
	};

	const moved = `\n${body}\n\n${body.replace('setup', 'other')}`;
	assert.deepEqual(drift_issues(copies(moved), recorded), []);
	const three = copies(`${moved}\n${body.replace('setup', 'third')}`);
	assert.equal(drift_issues(three, recorded).length, 3);
	assert.deepEqual(recorded_drift(three, recorded), recorded);
	assert.deepEqual(lowered_drift(copies(body), recorded), baseline());
});

test('short runs, overlapping steps and different string fixtures are not copies', () => {
	const short = 'step(1);'.repeat(9);

	const text = `
		function a() { ${short} }
		function b() { ${short} }
		function c() { ${'step(2);'.repeat(11)} }
		function d() { ${short} step('a b'); }
		function e() { ${short} step('ab'); }
	`;

	assert.deepEqual(
		test_copy_findings(test_windows('a.test.ts', text)),
		[],
	);
});

test('a raw tag in a file the baseline gave fewer of fails', () => {
	const found: DriftFinding[] = [
		{ ...finding('a.svelte'), check: 'raw_tags' },
		{ ...finding('a.svelte'), check: 'raw_tags' },
	];

	const issues = drift_issues(found, {
		...baseline(),
		raw_tags: { 'a.svelte': 1 },
	});

	assert.equal(issues.length, 2);
	assert.match(issues[0]!.message, /up from 1/);
});
