import type { EvalCase } from './cases.ts';
import { run_case, type RunOptions } from './run.ts';

async function verify_case(eval_case: EvalCase, options: RunOptions) {
	try {
		const { checks } = await run_case(eval_case, options);
		const failed = checks.filter((check) => !check.passed);
		const errors = failed.filter((check) => check.exit_code === null);

		if (errors.length)
			return `error: could not start or finish: ${errors.map((check) => check.name).join(', ')}`;

		if (!failed.length) return 'all checks already pass';

		return `fails at start: ${failed.map((check) => check.name).join(', ')}`;
	} catch (error) {
		options.signal?.throwIfAborted();

		const message =
			error instanceof Error ? error.message : String(error);

		return `error: ${message.split('\n', 1)[0]}`;
	}
}

/** Run setup and checks once per case, without a model or credentials. */
export async function verify_cases(
	cases: readonly EvalCase[],
	options: RunOptions,
): Promise<string> {
	const lines: string[] = [];

	for (const eval_case of cases) {
		const result = await verify_case(eval_case, options);
		lines.push(
			`${eval_case.name}: ${result}`.replace(/[\r\n]+/g, ' '),
		);
	}

	options.signal?.throwIfAborted();

	return lines.join('\n');
}
