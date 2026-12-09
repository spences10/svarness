import { compare, comparison_text, type Results } from './results.ts';

/** One step of the promotion gate and why it passed or failed. */
export type GateStep = {
	name: string;
	passed: boolean;
	detail: string;
};

// Passes per check, keyed `case/check`, across all attempts of a model.
function check_passes(results: Results, model: string) {
	const passes = new Map<string, number>();

	for (const run of results.runs) {
		if (run.model !== model) continue;

		for (const check of run.checks) {
			const key = `${run.case}/${check.name}`;
			passes.set(
				key,
				(passes.get(key) ?? 0) + (check.passed ? 1 : 0),
			);
		}
	}

	return passes;
}

const all_pass_count = (results: Results, model: string) =>
	results.runs.filter((run) => run.model === model && run.passed)
		.length;

/**
 * The tuning step: more runs passed every check, and no check passed
 * fewer times than before. A candidate that trades one check for
 * another is not an improvement.
 */
export function tuning_gate(
	baseline: Results,
	candidate: Results,
	model: string,
): GateStep {
	const before = all_pass_count(baseline, model);
	const after = all_pass_count(candidate, model);
	const old_passes = check_passes(baseline, model);
	const new_passes = check_passes(candidate, model);

	const regressed = [...old_passes].flatMap(([key, count]) =>
		(new_passes.get(key) ?? 0) < count ? [key] : [],
	);

	const passed = after > before && !regressed.length;
	const counts = `all-pass ${before} → ${after}`;

	return {
		name: `tuning suite on ${model}`,
		passed,
		detail: regressed.length
			? `${counts}; fewer passes on ${regressed.join(', ')}`
			: counts,
	};
}

/** A step that only asks for no model to be worse. */
export function not_worse_gate(
	name: string,
	baseline: Results,
	candidate: Results,
): GateStep {
	const result = compare(baseline, candidate);

	return {
		name,
		passed: result.none_worse,
		detail: comparison_text(result),
	};
}

/** A failed run: what the proposer needs to look into. */
export type EvalFailure = {
	case: string;
	attempt: number;
	model: string;
	session_id?: string;
	failed_checks: string[];
	error?: string;
};

export function failures_of(results: Results): EvalFailure[] {
	return results.runs
		.filter((run) => !run.passed)
		.map((run) => ({
			case: run.case,
			attempt: run.attempt,
			model: run.model,
			...(run.session_id && { session_id: run.session_id }),
			failed_checks: run.checks
				.filter((check) => !check.passed)
				.map((check) => check.name),
			...(run.error && { error: run.error }),
		}));
}

/** Cost of the runs, for the run summary. */
export const results_cost = (results: Results) =>
	results.runs.reduce((sum, run) => sum + run.cost_usd, 0);
