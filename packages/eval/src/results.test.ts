import * as v from 'valibot';
import { expect, test } from 'vite-plus/test';
import { not_worse_gate, tuning_gate } from './gate.ts';
import {
	compare,
	comparison_text,
	results_schema,
	summarize_runs,
	summary_table,
} from './results.ts';
import {
	sample_results as file,
	sample_run as run,
} from './sample-results.ts';

const model = 'a/m';
const failed = run(model, [true, false]);
const passed = run(model, [true, true]);
const second = run('b/m', [true, true]);

test('all-pass counts runs; the check rate pools every check', () => {
	// Run one passes both checks, run two passes one of three.
	const [summary] = summarize_runs([
		{ ...passed, cost_usd: 0.5 },
		run(model, [true, false, false], {
			input_tokens: 300,
			cost_usd: 1.5,
			error: 'boom',
		}),
	]);

	expect(summary.runs).toBe(2);
	expect(summary.errors).toBe(1);
	expect(summary.all_pass_rate).toBe(0.5);
	// 3 of 5 checks, not the mean of 100% and 33%.
	expect(summary.check_pass_rate).toBeCloseTo(0.6);
	expect(summary.mean_input_tokens).toBe(200);
	expect(summary.mean_cost_usd).toBe(1);
});

test('models are summarized separately, in order', () => {
	const rows = summarize_runs([second, failed, second]);
	expect(rows.map((row) => [row.model, row.runs])).toEqual([
		['b/m', 2],
		[model, 1],
	]);
	expect(summary_table(rows)).toContain('b/m');
});

test('adopt when no model got worse, reject when one did', () => {
	const baseline = file(failed, second);
	const same = compare(baseline, baseline);
	expect(same.none_worse).toBe(true);
	expect(same.all_better).toBe(false);

	const helps = compare(baseline, file(second, passed));
	expect(helps.none_worse).toBe(true);
	expect(helps.models.map((m) => m.change)).toEqual([
		'better',
		'same',
	]);

	const hurts = compare(
		baseline,
		file(passed, run('b/m', [true, false])),
	);

	expect(hurts.none_worse).toBe(false);
	expect(comparison_text(hurts)).toContain('Do not adopt');
});

const before = file(failed);
const after = file(passed);

test('more passing checks break ties but do not pass tuning', () => {
	const fewer = file(run(model, [false, false]));
	expect(compare(before, fewer).models[0].change).toBe('worse');
	expect(not_worse_gate('held-out', fewer, before).passed).toBe(true);
	expect(tuning_gate(fewer, before, model).passed).toBe(false);
	expect(tuning_gate(before, after, model).passed).toBe(true);
});

const twice = file(failed, { ...passed, attempt: 2 });

const five = file(
	...[passed, passed, failed, failed, failed].map((r, i) => ({
		...r,
		attempt: i + 1,
	})),
);

const other = { ...failed, case: 'other' };

const renamed = passed.checks.map((check) => ({
	...check,
	name: `new ${check.name}`,
}));

test.each([
	['1/2 vs 2/5', twice, five],
	['missing case', file(failed, other), after],
	['missing attempt', twice, { ...after, attempts: 2 }],
	['duplicate attempt', twice, { ...twice, runs: [passed, passed] }],
	['renamed checks', before, file({ ...passed, checks: renamed })],
	['missing check', before, file(run(model, [true]))],
	['different models', before, file(second)],
	['partial model overlap', file(failed, second), after],
])('reject %s', (_, a, b) => {
	const result = compare(a, b);
	expect(result.models).toEqual([]);
	expect(result.all_better).toBe(false);
	expect(result.none_worse).toBe(false);
	expect(comparison_text(result)).toContain('Cannot compare');
	expect(tuning_gate(a, b, model).passed).toBe(false);
	expect(not_worse_gate('held-out', a, b).passed).toBe(false);
});

test('models in one file only are reported', () => {
	expect(compare(file(failed), file(second)).unmatched).toEqual([
		model,
		'b/m',
	]);
});

test('a results file parses back', () => {
	const results = file(run(model, [true], { error: 'x' }));
	expect(
		v.parse(results_schema, JSON.parse(JSON.stringify(results))),
	).toEqual(results);
});
