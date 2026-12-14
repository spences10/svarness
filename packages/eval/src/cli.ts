import { join } from 'node:path';
import {
	compare_command,
	run_eval,
	run_help,
} from './eval-command.ts';
import { improve_command } from './improve-command.ts';
import { repo_tokens } from './run.ts';

const help_text = `Usage:
  pnpm run eval verify [--case name] [--cases dir]
  pnpm run eval run --model provider/model [--model ...] [options]
  pnpm run eval run --strategy file.json [--optimize] [--preview]
  pnpm run eval compare baseline.json candidate.json
  pnpm run eval improve --model provider/model [options]

${run_help('pnpm run eval')}
  Defaults here: --cases packages/eval/cases/tuning (and
  packages/eval/cases/held-out is the held-out suite), --out
  eval-results/<time>.json.

Options for improve (svarness proposes a harness change and gates it):
  --model       the cheap model the suites run on, and the proposer (required)
  --proposer    a different model for the proposer
  --confirm     a second model that must not get worse (e.g. a subscription)
  --rounds      proposals to try before giving up (default 5)
  --base        the ref changes start_dir from (default main)
  --local       keep a passing change on its branch; open no pull request
  --db          database file for the events (default: the one svarness uses)

Real runs call your model providers and bill your account.`;

// This repository's cases and results, as `pnpm run eval` has always used.
const repo_defaults = {
	cases: () => join(import.meta.dirname, '..', 'cases', 'tuning'),
	results: (workspace: string) => join(workspace, 'eval-results'),
	tokens: () => repo_tokens,
};

const [command, ...rest] = process.argv.slice(2);

// `pnpm --dir` moves the process; paths are read from where it started.
const start_dir = process.env.PWD ?? process.cwd();

try {
	if (command === 'run' || command === 'verify')
		await run_eval(
			rest,
			start_dir,
			repo_defaults,
			help_text,
			command,
		);
	else if (command === 'compare')
		await compare_command(rest, start_dir, help_text);
	else if (command === 'improve')
		await improve_command(rest, help_text);
	else throw new Error(help_text);
} catch (error) {
	console.error(error instanceof Error ? error.message : error);
	process.exitCode = 1;
}
