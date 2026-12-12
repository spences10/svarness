import assert from 'node:assert/strict';
import * as v from 'valibot';
import { test } from 'vite-plus/test';
import { declaration_findings } from './declarations.ts';
import {
	drift_baseline_schema,
	drift_issues,
	lowered_drift,
	recorded_drift,
	type DriftFinding,
} from './drift.ts';

const finding = (key: string, file = 'a.ts'): DriftFinding => ({
	check: 'shared_text',
	key,
	file,
	line: 1,
	message: `"${key}" is copied.`,
});

const baseline = (shared_text: Record<string, number>) => ({
	shared_text,
});

test('a finding the baseline does not list fails, with its advice', () => {
	assert.deepEqual(
		drift_issues([finding('Check passed')], {}).map(
			(issue) => issue.message,
		),
		['"Check passed" is copied.'],
	);
});

test.each(['constructor', 'toString', '__proto__', 'TwinWay'])(
	'duplicate exports of %s need an own count',
	(name) => {
		const item = { name, owner: 'app', exported: true, line: 1 };
		const files = ['a.ts', 'b.ts'];

		const found = declaration_findings(
			files.map((file) => ({ ...item, file })),
			new Map(),
		);

		const issues = drift_issues(found, { declarations: {} });
		assert.deepEqual(
			issues.map(({ file }) => file),
			files,
		);

		const seeded = recorded_drift(found, {});
		const recorded = v.parse(drift_baseline_schema, seeded);
		assert.deepEqual(drift_issues(found, recorded), []);
		assert.equal(
			v.is(drift_baseline_schema, {
				declarations: { [name]: 'two' },
			}),
			false,
		);
	},
);

const copies = [
	finding('Check passed'),
	finding('Check passed', 'b.ts'),
];

const recorded_copies = baseline({ 'Check passed': 2 });

test('a baselined finding passes', () => {
	assert.deepEqual(drift_issues(copies, recorded_copies), []);
});

test('a baselined key found in more places fails', () => {
	const issues = drift_issues(
		[...copies, finding('Check passed', 'c.ts')],
		recorded_copies,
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

const raw: DriftFinding = {
	...finding('a.svelte'),
	check: 'raw_tags',
};

test('recording seeds only missing checks, never existing or cleared ones', () => {
	const previous = v.parse(drift_baseline_schema, {
		shared_text: {},
		renderer_only: { 'old.ts': 1 },
	});

	const found: DriftFinding[] = [
		raw,
		raw,
		{ ...finding('new.ts'), check: 'renderer_only' },
		finding('New copy'),
	];

	const seeded = recorded_drift(found, previous);
	assert.deepEqual(seeded, {
		...previous,
		button_keys: {},
		declarations: {},
		raw_tags: { 'a.svelte': 2 },
	});
	assert.deepEqual(recorded_drift([...found, raw], seeded), seeded);
	assert.deepEqual(lowered_drift([], previous), {
		...previous,
		renderer_only: {},
	});
});

test('a raw tag in a file the baseline gave fewer of fails', () => {
	const issues = drift_issues([raw, raw], {
		raw_tags: { 'a.svelte': 1 },
	});

	assert.equal(issues.length, 2);
	assert.match(issues[0]!.message, /up from 1/);
});
