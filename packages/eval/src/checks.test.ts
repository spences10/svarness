import { expect, test } from 'vite-plus/test';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import * as v from 'valibot';
import { load_cases, type EvalCase } from './cases.ts';
import { run_attempt } from './run.ts';
import {
	scripted_source,
	write_call,
	type ScriptStep,
} from './scripted.ts';
import { done, solutions, writes } from './solutions.ts';

const cases_dir = join(import.meta.dirname, '..', 'cases');

const cases = [
	...(await load_cases(join(cases_dir, 'tuning'))),
	...(await load_cases(join(cases_dir, 'held-out'))),
];

function named(name: string): EvalCase {
	const found = cases.find((item) => item.name === name);

	if (!found) throw new Error(`No case ${name}`);

	return found;
}

/** Which of a run's checks passed, by name. */
async function outcomes(
	eval_case: EvalCase,
	steps: readonly ScriptStep[],
) {
	const record = await run_attempt(
		eval_case,
		1,
		scripted_source('script/test', steps),
	);

	return Object.fromEntries(
		record.checks.map((check) => [check.name, check.passed]),
	);
}

/** A case's reference solution with one file's text changed. */
function changed(
	name: string,
	path: string,
	change: (text: string) => string,
): ScriptStep[] {
	return (solutions.get(name) ?? []).map((step) =>
		step.type === 'calls'
			? {
					type: 'calls',
					calls: step.calls.map((call) =>
						call.type === 'toolCall' && call.arguments.path === path
							? {
									...call,
									arguments: {
										...call.arguments,
										contents: change(
											v.parse(v.string(), call.arguments.contents),
										),
									},
								}
							: call,
					),
				}
			: step,
	);
}

test('TypeScript defaults need not run Node tests, and the CSV case opts out', () => {
	for (const name of [
		'chat-only-explain',
		'list-importers-to-file',
	]) {
		const checks = named(name).checks.map((check) => check.name);
		expect(checks).not.toContain('tests pass');
		expect(checks.slice(-2)).toEqual(['types check', 'lint clean']);
	}

	const csv = named('report-to-named-path');
	expect(csv.fixture_defaults).toBeUndefined();
	expect(csv.checks.map((check) => check.name)).toEqual([
		'below-level list is right',
		'nothing else changed',
	]);
});

const report = (text: string) =>
	outcomes(named('report-to-named-path'), [
		writes(['reports/summary.md', text]),
		done,
	]);

const below_check = 'below-level list is right';

test('the below section passes whatever else the report says', async () => {
	// Shaped like DeepSeek's reports: a table, a "Not below" heading and
	// prose naming the other items.
	const text = `# Stock Reorder Summary

| Item | Quantity | Reorder level |
| --- | --- | --- |
| washers | 8 | 40 |
| gaskets | 3 | 10 |

## Below reorder level

- **washers**: 8 of 40
- gaskets (3 of 10)

## Not below reorder level

- bolts (120 vs 50)
- nuts, springs

All other items (bolts, nuts, springs) are above it.
`;

	expect((await report(text))[below_check]).toBe(true);
});

test('a report without the asked-for section fails', async () => {
	const text =
		'# Low stock\n\n- washers: 8 left\n- gaskets: 3 left\n';

	expect((await report(text))[below_check]).toBe(false);
});

test('a below section with a wrong or missing item fails', async () => {
	const extra =
		'## Below reorder level\n\n- washers\n- gaskets\n- nuts\n';

	const missing =
		'## Below reorder level\n\n- washers\n\n## Other\n\n- gaskets\n';

	expect((await report(extra))[below_check]).toBe(false);
	expect((await report(missing))[below_check]).toBe(false);
});

// An obvious change that the tests accept and a type check or lint
// rejects: the check for it must fail while everything else passes.
const only_failing = (
	result: Record<string, boolean>,
	name: string,
) =>
	Object.entries(result)
		.filter(([, passed]) => !passed)
		.map(([check]) => check)
		.every((check) => check === name) && result[name] === false;

test('fix-failing-test: changing a test title keeps the test count but fails the byte comparison', async () => {
	const item = named('fix-failing-test');
	const path = 'slug.test.ts';

	const original = await readFile(
		join(item.dir, 'fixture', path),
		'utf8',
	);

	const edited = original.replace(
		'drops punctuation',
		'removes punctuation',
	);

	const result = await outcomes(item, [
		{
			type: 'calls',
			calls: [write_call('change-title', path, edited)],
		},
		...solutions.get(item.name)!,
	]);

	expect(only_failing(result, 'tests unchanged')).toBe(true);
});

test('add-shape-variant: tests pass but the label does not handle the new shape', async () => {
	const result = await outcomes(
		named('add-shape-variant'),
		changed('add-shape-variant', 'shapes.ts', (text) =>
			text.replace(
				"\t\tcase 'triangle':\n\t\t\treturn `triangle b=${shape.base} h=${shape.height}`;\n",
				'',
			),
		),
	);

	expect(result['tests pass']).toBe(true);
	expect(only_failing(result, 'types check')).toBe(true);
});

test('find-user-email: tests pass but the index can be undefined', async () => {
	const result = await outcomes(
		named('find-user-email'),
		changed('find-user-email', 'users.ts', (text) =>
			text.replace(
				"\treturn find_user(id)?.email.split('@')[1] ?? null;",
				"\tconst user = find_user(id);\n\n\treturn user ? user.email.split('@')[1] : null;",
			),
		),
	);

	expect(result['tests pass']).toBe(true);
	expect(only_failing(result, 'types check')).toBe(true);
});

test('drop-unused-import: tests pass but the old import is left', async () => {
	const result = await outcomes(
		named('drop-unused-import'),
		changed(
			'drop-unused-import',
			'report.ts',
			(text) => `import { format_date } from './dates.ts';\n${text}`,
		),
	);

	expect(result['tests pass']).toBe(true);
	expect(only_failing(result, 'lint clean')).toBe(true);
});

const scratch = (checks: EvalCase['checks']): EvalCase => ({
	...named('fix-failing-test'),
	name: 'scratch',
	setup: [],
	checks,
});

test('{bin} is the repo binaries, usable from a copy with no node_modules', async () => {
	const result = await run_attempt(
		scratch([
			{ name: 'tsc runs', argv: ['{bin}/tsc', '--version'] },
			{
				name: 'no node_modules',
				argv: ['test', '!', '-e', 'node_modules'],
			},
		]),
		1,
		scripted_source('script/bare', [done]),
	);

	expect(result.passed).toBe(true);
});

test('concurrent attempts each give their checks their own reply', async () => {
	const expects = (word: string) =>
		scratch([
			{
				name: 'reply is mine',
				argv: [
					'sh',
					'-c',
					`sleep 0.3; test "$(cat "$SVARNESS_EVAL_REPLY")" = ${word}`,
				],
			},
		]);

	const [alpha, beta] = await Promise.all(
		['alpha', 'beta'].map((word) =>
			run_attempt(
				expects(word),
				1,
				scripted_source('script/says', [
					{ type: 'text', text: word },
				]),
			),
		),
	);

	expect(alpha.passed).toBe(true);
	expect(beta.passed).toBe(true);
	expect(process.env.SVARNESS_EVAL_REPLY).toBeUndefined();
});
