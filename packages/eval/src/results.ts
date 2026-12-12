import * as v from 'valibot';

const check_result = v.object({
	name: v.string(),
	passed: v.boolean(),
	exit_code: v.nullable(v.number()),
});

const run_record = v.object({
	case: v.string(),
	attempt: v.number(),
	model: v.string(),
	// The observability session of this attempt's trace. Absent in
	// results written before eval runs were recorded.
	session_id: v.optional(v.string()),
	checks: v.array(check_result),
	// Every check passed.
	passed: v.boolean(),
	// Model requests the turn made.
	rounds: v.number(),
	input_tokens: v.number(),
	output_tokens: v.number(),
	cache_read_tokens: v.number(),
	cache_write_tokens: v.number(),
	cost_usd: v.number(),
	duration_ms: v.number(),
	// Why the turn threw; the checks still ran on what it left.
	error: v.optional(v.string()),
});

export const results_schema = v.object({
	version: v.literal(1),
	started_at: v.string(),
	attempts: v.number(),
	models: v.array(v.string()),
	runs: v.array(run_record),
});

export type CheckOutcome = v.InferOutput<typeof check_result>;

export type RunRecord = v.InferOutput<typeof run_record>;

export type Results = v.InferOutput<typeof results_schema>;

export type ModelSummary = ReturnType<typeof summarize_model>;

const mean = (values: readonly number[]) =>
	values.length
		? values.reduce((sum, value) => sum + value, 0) / values.length
		: 0;

function summarize_model(model: string, runs: readonly RunRecord[]) {
	// Pool checks across runs; all-pass counts only whole runs.
	const checks = runs.flatMap((run) => run.checks);

	return {
		model,
		runs: runs.length,
		errors: runs.filter((run) => run.error !== undefined).length,
		all_pass_rate: mean(runs.map((run) => Number(run.passed))),
		check_pass_rate: mean(checks.map((c) => Number(c.passed))),
		mean_rounds: mean(runs.map((run) => run.rounds)),
		mean_input_tokens: mean(runs.map((run) => run.input_tokens)),
		mean_output_tokens: mean(runs.map((run) => run.output_tokens)),
		mean_cache_read_tokens: mean(
			runs.map((run) => run.cache_read_tokens),
		),
		mean_cost_usd: mean(runs.map((run) => run.cost_usd)),
		mean_duration_ms: mean(runs.map((run) => run.duration_ms)),
	};
}

const by_model = (runs: readonly RunRecord[]) =>
	Map.groupBy(runs, (run) => run.model);

/** One summary per model, in the order the models first appear. */
export function summarize_runs(runs: readonly RunRecord[]) {
	return [...by_model(runs)].map(([model, group]) =>
		summarize_model(model, group),
	);
}

const same_names = (expected: Set<string>, names: string[]) =>
	expected.size > 0 &&
	names.length === expected.size &&
	new Set(names).isSupersetOf(expected);

const check_names = (run: RunRecord) =>
	run.checks.map((check) => check.name);

/** Both files must cover the same model × case × attempt grid exactly once. */
export function sample_problem(
	baseline: Results,
	candidate: Results,
) {
	const { attempts } = baseline;
	const models = new Set(baseline.models);
	const cases = new Map<string, Set<string>>();

	for (const run of baseline.runs)
		cases.set(run.case, new Set(check_names(run)));

	if (!cases.size) return 'No cases.';

	if (attempts !== candidate.attempts)
		return `Attempts differ: ${attempts} and ${candidate.attempts}.`;

	if (!Number.isInteger(attempts) || attempts < 1)
		return 'Invalid attempt count.';

	for (const file of [baseline, candidate]) {
		if (!same_names(models, file.models))
			return 'Different or duplicate models.';
		const seen = new Set<string>();

		for (const run of file.runs) {
			const { model, case: name, attempt } = run;
			const expected = cases.get(name);

			if (!models.has(model) || !expected)
				return `Unexpected model or case: ${model} ${name}.`;

			if (!same_names(expected, check_names(run)))
				return `Different or missing checks for ${name}.`;

			const key = JSON.stringify([model, name, attempt]);

			if (
				!Number.isInteger(attempt) ||
				attempt < 1 ||
				attempt > attempts ||
				seen.has(key)
			)
				return `Invalid or duplicate attempt: ${model} ${name}#${attempt}.`;
			seen.add(key);
		}

		if (seen.size !== models.size * cases.size * attempts)
			return 'Missing case or attempt.';
	}
}

export type ModelChange = 'better' | 'same' | 'worse';

export type ModelComparison = {
	model: string;
	baseline: ModelSummary;
	candidate: ModelSummary;
	// The whole-task pass rate decides; the pooled check rate breaks a tie.
	change: ModelChange;
};

export type Comparison = {
	models: ModelComparison[];
	// When present, neither verdict applies.
	problem?: string;
	unmatched: string[];
	// Models compared, and none got worse.
	none_worse: boolean;
	// Models compared, and every one got better.
	all_better: boolean;
};

function change_of(a: ModelSummary, b: ModelSummary): ModelChange {
	for (const rate of ['all_pass_rate', 'check_pass_rate'] as const) {
		const gain = b[rate] - a[rate];

		if (Math.abs(gain) > 1e-9) return gain > 0 ? 'better' : 'worse';
	}

	return 'same';
}

/**
 * Baseline against candidate, model by model. Adopt a harness change
 * when `none_worse`; it is a clear win when `all_better`.
 */
export function compare(
	baseline: Results,
	candidate: Results,
): Comparison {
	const problem = sample_problem(baseline, candidate);

	if (problem)
		return {
			problem,
			models: [],
			unmatched: [
				...new Set(baseline.models).symmetricDifference(
					new Set(candidate.models),
				),
			],
			none_worse: false,
			all_better: false,
		};

	const after = by_model(candidate.runs);

	const models = summarize_runs(baseline.runs).map((base) => {
		const model = base.model;
		const next = summarize_model(model, after.get(model)!);

		return {
			model,
			baseline: base,
			candidate: next,
			change: change_of(base, next),
		};
	});

	return {
		models,
		unmatched: [],
		none_worse: models.every((item) => item.change !== 'worse'),
		all_better: models.every((item) => item.change === 'better'),
	};
}

const percent = (value: number) => `${(value * 100).toFixed(0)}%`;
const whole = (value: number) => Math.round(value).toString();
const dollars = (value: number) => `$${value.toFixed(4)}`;
const arrow = (from: string, to: string) => `${from} -> ${to}`;

function table(rows: readonly (readonly string[])[]) {
	const widths = rows[0].map((_, i) =>
		Math.max(...rows.map((row) => row[i].length)),
	);

	return rows
		.map((row) =>
			row
				.map((cell, i) => cell.padEnd(widths[i]))
				.join('  ')
				.trimEnd(),
		)
		.join('\n');
}

/** The console table: one row per model. */
export function summary_table(
	summaries: readonly ModelSummary[],
): string {
	return table([
		[
			'model',
			'runs',
			'errors',
			'all-pass',
			'checks',
			'rounds',
			'input tok',
			'output tok',
			'cost',
		],
		...summaries.map((s) => [
			s.model,
			String(s.runs),
			String(s.errors),
			percent(s.all_pass_rate),
			percent(s.check_pass_rate),
			s.mean_rounds.toFixed(1),
			whole(s.mean_input_tokens),
			whole(s.mean_output_tokens),
			dollars(s.mean_cost_usd),
		]),
	]);
}

function verdict(result: Comparison) {
	if (!result.none_worse)
		return 'Do not adopt: at least one model got worse.';

	return result.all_better
		? 'Adopt: every model got better.'
		: 'No model got worse. Adopt if at least one got better or cost fell.';
}

/** The compare output: per model, then the verdict. */
export function comparison_text(result: Comparison): string {
	if (result.problem) {
		const names = result.unmatched.join(', ');

		return `Cannot compare: ${result.problem}${names ? ` Not in both files: ${names}` : ''}`;
	}

	const rows = [
		[
			'model',
			'all-pass',
			'checks',
			'input tok',
			'output tok',
			'cost',
			'change',
		],
		...result.models.map(
			({ baseline: a, candidate: b, model, change }) => [
				model,
				arrow(percent(a.all_pass_rate), percent(b.all_pass_rate)),
				arrow(percent(a.check_pass_rate), percent(b.check_pass_rate)),
				arrow(whole(a.mean_input_tokens), whole(b.mean_input_tokens)),
				arrow(
					whole(a.mean_output_tokens),
					whole(b.mean_output_tokens),
				),
				arrow(dollars(a.mean_cost_usd), dollars(b.mean_cost_usd)),
				change,
			],
		),
	];

	return `${table(rows)}\n${verdict(result)}`;
}
