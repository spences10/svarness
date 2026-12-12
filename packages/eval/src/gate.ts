import {
	compare,
	comparison_text,
	sample_problem,
	type Results,
} from './results.ts';

/** One step of the promotion gate and why it passed or failed. */
export type GateStep = {
	name: string;
	passed: boolean;
	detail: string;
};

function passes_for(results: Results, model: string) {
	const checks = new Map<string, number>();
	let all = 0;

	for (const run of results.runs) {
		if (run.model !== model) continue;

		if (run.passed) all++;

		for (const check of run.checks) {
			const key = `${run.case}/${check.name}`;

			if (check.passed) checks.set(key, (checks.get(key) ?? 0) + 1);
		}
	}

	return { all, checks };
}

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
	const name = `tuning suite on ${model}`;
	const problem = sample_problem(baseline, candidate);

	if (problem) return { name, passed: false, detail: problem };

	const before = passes_for(baseline, model);
	const after = passes_for(candidate, model);

	const regressed = [...before.checks].flatMap(([key, count]) =>
		(after.checks.get(key) ?? 0) < count ? [key] : [],
	);

	const counts = `all-pass ${before.all} → ${after.all}`;

	return {
		name,
		passed: after.all > before.all && !regressed.length,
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
