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

export type ModelSummary = {
	model: string;
	runs: number;
	errors: number;
	// Share of runs where every check passed.
	all_pass_rate: number;
	// Share of all checks, pooled across runs, that passed.
	check_pass_rate: number;
	mean_rounds: number;
	mean_input_tokens: number;
	mean_output_tokens: number;
	mean_cache_read_tokens: number;
	mean_cost_usd: number;
	mean_duration_ms: number;
};

const mean = (values: readonly number[]) =>
	values.length
		? values.reduce((sum, value) => sum + value, 0) / values.length
		: 0;

function summarize_model(
	model: string,
	runs: readonly RunRecord[],
): ModelSummary {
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

/** One summary per model, in the order the models first appear. */
export function summarize_runs(
	runs: readonly RunRecord[],
): ModelSummary[] {
	const by_model = new Map<string, RunRecord[]>();

	for (const run of runs)
		by_model.set(run.model, [
			...(by_model.get(run.model) ?? []),
			run,
		]);

	return [...by_model].map(([model, group]) =>
		summarize_model(model, group),
	);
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
	// In one file only, so there is nothing to compare.
	unmatched: string[];
	// Models compared, and none got worse.
	none_worse: boolean;
	// Models compared, and every one got better.
	all_better: boolean;
};

function change_of(
	baseline: ModelSummary,
	candidate: ModelSummary,
): ModelChange {
	const steps = [
		candidate.all_pass_rate - baseline.all_pass_rate,
		candidate.check_pass_rate - baseline.check_pass_rate,
	];

	const decisive = steps.find((step) => Math.abs(step) > 1e-9) ?? 0;

	if (decisive > 0) return 'better';

	return decisive < 0 ? 'worse' : 'same';
}

/**
 * Baseline against candidate, model by model. Adopt a harness change
 * when `none_worse`; it is a clear win when `all_better`.
 */
export function compare(
	baseline: Results,
	candidate: Results,
): Comparison {
	const before = summarize_runs(baseline.runs);
	const after = summarize_runs(candidate.runs);
	const models: ModelComparison[] = [];

	for (const base of before) {
		const next = after.find((item) => item.model === base.model);

		if (next)
			models.push({
				model: base.model,
				baseline: base,
				candidate: next,
				change: change_of(base, next),
			});
	}

	const names = new Set(models.map((item) => item.model));

	const unmatched = [...before, ...after].flatMap((item) =>
		names.has(item.model) ? [] : [item.model],
	);

	return {
		models,
		unmatched: [...new Set(unmatched)],
		none_worse:
			models.length > 0 &&
			models.every((item) => item.change !== 'worse'),
		all_better:
			models.length > 0 &&
			models.every((item) => item.change === 'better'),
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
	if (!result.models.length)
		return 'No model in both files; nothing to compare.';

	if (!result.none_worse)
		return 'Do not adopt: at least one model got worse.';

	return result.all_better
		? 'Adopt: every model got better.'
		: 'No model got worse. Adopt if at least one got better or cost fell.';
}

/** The compare output: per model, then the verdict. */
export function comparison_text(result: Comparison): string {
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

	const lines = [table(rows)];

	if (result.unmatched.length)
		lines.push(`Not in both files: ${result.unmatched.join(', ')}`);
	lines.push(verdict(result));

	return lines.join('\n');
}
