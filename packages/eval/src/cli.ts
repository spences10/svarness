import { default_auth_path } from '@svarness/model';
import { open_observability } from '@svarness/observability';
import { open_database } from '@svarness/sqlite';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import * as v from 'valibot';
import { load_cases } from './cases.ts';
import { live_sources } from './live.ts';
import { eval_redactor } from './observe.ts';
import {
	compare,
	comparison_text,
	results_schema,
	summarize_runs,
	summary_table,
	type Results,
} from './results.ts';
import { improve_command } from './improve-command.ts';
import { default_run_options, run_all } from './run.ts';

const help_text = `Usage:
  pnpm run eval run --model provider/model [--model ...] [options]
  pnpm run eval compare baseline.json candidate.json
  pnpm run eval improve --model provider/model [options]

Options for run:
  --model       provider/model to test; repeat for several (required)
  --attempts    attempts per case and model (default 3)
  --case        run only this case; repeat for several
  --cases       directory of cases (default packages/eval/cases/tuning;
                packages/eval/cases/held-out is the held-out suite)
  --out         results file (default eval-results/<time>.json)
  --rounds      tool rounds per turn (default ${default_run_options.rounds})
  --timeout     seconds per turn and per check (default ${default_run_options.timeout_ms / 1000})
  --thinking    thinking level for every model
  --suite       suite label on the run's events (default: the cases directory's name)
  --db          database file for the run's events (default: svarness's state.db)
  --keep        keep each run's temp directory

Options for improve (svarness proposes a harness change and gates it):
  --model       the cheap model the suites run on, and the proposer (required)
  --proposer    a different model for the proposer
  --confirm     a second model that must not get worse (e.g. a subscription)
  --rounds      proposals to try before giving up (default 5)
  --base        the ref changes start from (default main)
  --local       keep a passing change on its branch; open no pull request
  --db          database file for the events (default: svarness's state.db)

Real runs call your model providers and bill your account.`;

const default_cases = join(
	import.meta.dirname,
	'..',
	'cases',
	'tuning',
);

/** `pnpm --dir` moves the process; paths are read from where it started. */
const from_start = (path: string) =>
	resolve(process.env.PWD ?? process.cwd(), path);

async function read_results(path: string): Promise<Results> {
	return v.parse(
		results_schema,
		JSON.parse(await readFile(from_start(path), 'utf8')),
	);
}

async function run_eval(args: string[]) {
	const { values } = parseArgs({
		args,
		options: {
			model: { type: 'string', multiple: true },
			attempts: { type: 'string', default: '3' },
			case: { type: 'string', multiple: true },
			cases: { type: 'string', default: default_cases },
			out: { type: 'string' },
			rounds: { type: 'string' },
			timeout: { type: 'string' },
			thinking: { type: 'string' },
			suite: { type: 'string' },
			db: { type: 'string' },
			keep: { type: 'boolean', default: false },
		},
	});

	const models = values.model ?? [];
	const attempts = Number(values.attempts);

	if (!models.length || !Number.isInteger(attempts) || attempts < 1)
		throw new Error(help_text);

	const cases = await load_cases(
		from_start(values.cases),
		values.case,
	);

	const sources = await live_sources(models, values.thinking);
	const started_at = new Date().toISOString();

	console.error(
		`${cases.length * attempts * models.length} runs against real models; this bills your providers.`,
	);

	// The same file the terminal writes, unless --db names another. The
	// events are redacted as the terminal's are.
	using db = open_database(values.db && from_start(values.db));

	const store = open_observability(db, {
		redact: eval_redactor(default_auth_path()),
		on_error: (message) =>
			console.error(`Observability write failed: ${message}`),
	});

	const options = {
		...default_run_options,
		observation: {
			store,
			eval_run_id: crypto.randomUUID(),
			suite: values.suite ?? basename(from_start(values.cases)),
		},
		...(values.rounds && { rounds: Number(values.rounds) }),
		...(values.timeout && {
			timeout_ms: Number(values.timeout) * 1000,
		}),
		keep: values.keep,
	};

	const runs = await run_all(
		cases,
		sources,
		attempts,
		options,
		(run) =>
			console.error(
				`${run.model} ${run.case}#${run.attempt}: ${run.passed ? 'pass' : 'fail'}${run.error ? ` (${run.error})` : ''}`,
			),
	);

	const results: Results = {
		version: 1,
		started_at,
		attempts,
		models,
		runs,
	};

	const out = from_start(
		values.out ??
			join('eval-results', `${started_at.replaceAll(':', '-')}.json`),
	);

	await mkdir(dirname(out), { recursive: true });
	await writeFile(out, JSON.stringify(results, null, '\t') + '\n');
	console.log(summary_table(summarize_runs(runs)));
	console.log(`Results: ${out}`);
	console.log(
		`Events: ${db.filename} (run ${options.observation.eval_run_id})`,
	);
}

async function compare_command(args: string[]) {
	const [baseline, candidate] = args;

	if (!baseline || !candidate || args.length !== 2)
		throw new Error(help_text);

	console.log(
		comparison_text(
			compare(
				await read_results(baseline),
				await read_results(candidate),
			),
		),
	);
}

const [command, ...rest] = process.argv.slice(2);

try {
	if (command === 'run') await run_eval(rest);
	else if (command === 'compare') await compare_command(rest);
	else if (command === 'improve')
		await improve_command(rest, help_text);
	else throw new Error(help_text);
} catch (error) {
	console.error(error instanceof Error ? error.message : error);
	process.exitCode = 1;
}
