import { cases_folder } from '@svarness/eval-case';
import type { ModelAccess } from '@svarness/model';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import {
	compare_command,
	run_eval,
	run_help,
} from './eval-command.ts';
import { live_sources } from './live.ts';
import { project_results } from './replay/advice.ts';
import {
	replay_service,
	type WorkflowHost,
} from './replay/service.ts';

export { project_advice } from './replay/advice.ts';

export const eval_usage = `Usage:
  svarness eval verify [--case name] [--cases dir]
  svarness eval run --model provider/model [--model ...] [options]
  svarness eval run --strategy file.json [--optimize] [--preview]
  svarness eval compare baseline.json candidate.json

Cases live in .svarness/evals/. Verify runs setup and checks without a
model. Run --preview lists the experiment without executing it.

${run_help('svarness')}
  Defaults: --cases .svarness/evals, --out
  .svarness/eval-results/<time>.json (git-ignore it).

Real runs call your model providers and bill your account.`;

export function bundled_checks_dir(
	here: string = import.meta.dirname,
): string | undefined {
	const bundled = join(here, 'eval-checks');

	if (existsSync(join(bundled, 'file-text.js'))) return bundled;

	const source = join(here, '..', 'checks');

	if (existsSync(join(source, 'file-text.ts'))) return source;
}

export const project_defaults = () => ({
	cases: cases_folder,
	results: project_results,
	tokens: (workspace: string) => {
		const checks = bundled_checks_dir();

		if (!checks)
			throw new Error('The shared check scripts are missing.');

		return { checks, bin: join(workspace, 'node_modules', '.bin') };
	},
});

export function session_workflow(
	host: WorkflowHost,
	access: ModelAccess,
) {
	return replay_service(host, {
		...project_defaults(),
		sources: (ids, thinking) => live_sources(ids, thinking, access),
	});
}

export async function eval_main(
	args: string[],
	start: string,
	trust_setting: string,
) {
	const [command, ...rest] = args;

	if (command === '--help' || command === '-h')
		console.log(eval_usage);
	else if (command === 'run' || command === 'verify')
		await run_eval(
			rest,
			start,
			{ ...project_defaults(), trust: { setting: trust_setting } },
			eval_usage,
			command,
		);
	else if (command === 'compare')
		await compare_command(rest, start, eval_usage);
	else throw new Error(eval_usage);
}
