// `svarness eval`: the part of the eval runner the published package
// ships (run and compare, on your own project). `improve` is not here:
// it edits this repository and stays in cli.ts.
import { cases_folder } from '@svarness/eval-case';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import {
	compare_command,
	run_eval,
	run_help,
} from './eval-command.ts';

export const eval_usage = `Usage:
  svarness eval run --model provider/model [--model ...] [options]
  svarness eval compare baseline.json candidate.json

Runs the cases in .svarness/evals/ of the project folder against real
models and compares two results files. No UI is started.

${run_help('svarness')}
  Defaults: --cases .svarness/evals, --out
  .svarness/eval-results/<time>.json (git-ignore it).

Real runs call your model providers and bill your account.`;

/**
 * The shared check scripts: copied next to the bundle by the build
 * (`dist/eval-checks`), or in this package's `checks/` from source.
 */
export function bundled_checks_dir(
	here: string = import.meta.dirname,
): string | undefined {
	return [join(here, 'eval-checks'), join(here, '..', 'checks')].find(
		(dir) => existsSync(join(dir, 'file-text.js')),
	);
}

const project_defaults = (setting: string) => ({
	cases: cases_folder,
	results: (workspace: string) =>
		join(workspace, '.svarness', 'eval-results'),
	tokens: (workspace: string) => {
		const checks = bundled_checks_dir();

		if (!checks)
			throw new Error('The shared check scripts are missing.');

		return { checks, bin: join(workspace, 'node_modules', '.bin') };
	},
	trust: { setting },
});

/** Runs `svarness eval <args>`; rejects with what to print. */
export async function eval_main(
	args: string[],
	start: string,
	// The Project trust setting (ask, always, never), read by the caller.
	trust_setting: string,
) {
	const [command, ...rest] = args;

	if (command === '--help' || command === '-h')
		console.log(eval_usage);
	else if (command === 'run')
		await run_eval(
			rest,
			start,
			project_defaults(trust_setting),
			eval_usage,
		);
	else if (command === 'compare')
		await compare_command(rest, start, eval_usage);
	else throw new Error(eval_usage);
}
