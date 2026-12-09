import assert from 'node:assert/strict';
import { test } from 'vite-plus/test';
import {
	drift_issues,
	lowered_drift,
	type DriftBaseline,
	type DriftFinding,
} from './drift.ts';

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
		{
			button_keys: {},
			shared_text: { 'Check passed': 1, 'Pinned widgets': 2 },
			declarations: {},
		},
	);
});
