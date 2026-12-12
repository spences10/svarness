import { default_auth_path, open_trust_store } from '@svarness/model';
import { open_observability } from '@svarness/observability';
import { open_database } from '@svarness/sqlite';
import {
	inside,
	relative_inside,
} from '@svarness/workspace-host/paths';
import {
	mkdir,
	readFile,
	realpath,
	writeFile,
} from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import * as v from 'valibot';
import { load_cases } from './cases.ts';
import { cases_trust_problem } from './eval-trust.ts';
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
import {
	default_run_options,
	run_all,
	type CheckTokens,
} from './run.ts';

/** Where `run` looks and writes when a flag does not say. */
export type EvalDefaults = {
	// The cases directory, from the project folder.
	cases(workspace: string): string;
	// The results directory, from the project folder.
	results(workspace: string): string;
	tokens(workspace: string): CheckTokens;
	// How cases inside the project follow the folder's trust, or undefined
	// when they do not.
	trust?: { setting: string };
	// The models to run; real ones from their names unless a test says.
	sources?: typeof live_sources;
};

export const run_help = (command: string) => `Options for run:
  --model       provider/model to test; repeat for several (required)
  --attempts    attempts per case and model (default 3)
  --case        run only this case; repeat for several
  --cases       directory of cases
  --workspace   the project folder (default: where ${command} was started)
  --out         results file
  --rounds      tool rounds per turn (default ${default_run_options.rounds})
  --timeout     seconds per turn and per check (default ${default_run_options.timeout_ms / 1000})
  --thinking    thinking level for every model
  --suite       suite label on the run's events (default: the cases directory's name)
  --db          database file for the run's events (default: the database svarness uses)
  --keep        keep each run's temp directory
  --approve, --no-approve
                trust the project's cases for this run, or not`;

/** `pnpm --dir` moves the process; paths are read from where it started. */
const from_start = (start: string, path: string) =>
	resolve(start, path);

async function read_results(
	start: string,
	path: string,
): Promise<Results> {
	return v.parse(
		results_schema,
		JSON.parse(await readFile(from_start(start, path), 'utf8')),
	);
}

const parse_run = (args: string[]) =>
	parseArgs({
		args,
		options: {
			model: { type: 'string', multiple: true },
			attempts: { type: 'string', default: '3' },
			case: { type: 'string', multiple: true },
			cases: { type: 'string' },
			workspace: { type: 'string' },
			out: { type: 'string' },
			rounds: { type: 'string' },
			timeout: { type: 'string' },
			thinking: { type: 'string' },
			suite: { type: 'string' },
			db: { type: 'string' },
			keep: { type: 'boolean', default: false },
			approve: { type: 'boolean', default: false },
			'no-approve': { type: 'boolean', default: false },
		},
	}).values;

type RunValues = ReturnType<typeof parse_run>;

/** The project folder and cases directory a run names, after the trust check. */
async function run_target(
	values: RunValues,
	start: string,
	defaults: EvalDefaults,
) {
	const named = from_start(start, values.workspace ?? '.');
	const workspace = await realpath(named);

	let cases_dir = values.cases
		? from_start(start, values.cases)
		: defaults.cases(workspace);

	if (defaults.trust) {
		// A link in the project still needs trust. Resolve external names
		// before both checking and loading, in case they link back in.
		const rel = relative_inside(named, cases_dir);

		if (rel !== undefined) cases_dir = join(workspace, rel);
		else if (!inside(workspace, cases_dir))
			cases_dir = await realpath(cases_dir);

		const problem = cases_trust_problem({
			workspace,
			cases: cases_dir,
			setting: defaults.trust.setting,
			store: open_trust_store(default_auth_path()),
			...((values.approve || values['no-approve']) && {
				override: values.approve,
			}),
		});

		if (problem) throw new Error(problem);
	}

	return { workspace, cases_dir };
}

async function write_results(
	results: Results,
	out: string,
	table: string,
) {
	await mkdir(dirname(out), { recursive: true });
	await writeFile(out, JSON.stringify(results, null, '\t') + '\n');
	console.log(table);
	console.log(`Results: ${out}`);
}

/**
 * `eval run`: every case, attempt and model, results to a file and a
 * table on stdout. `start` is where relative paths begin.
 */
export async function run_eval(
	args: string[],
	start: string,
	defaults: EvalDefaults,
	help: string,
) {
	const values = parse_run(args);
	const models = values.model ?? [];
	const attempts = Number(values.attempts);

	if (
		!models.length ||
		!Number.isInteger(attempts) ||
		attempts < 1 ||
		(values.approve && values['no-approve'])
	)
		throw new Error(help);

	const { workspace, cases_dir } = await run_target(
		values,
		start,
		defaults,
	);

	const cases = await load_cases(cases_dir, values.case);

	const sources = await (defaults.sources ?? live_sources)(
		models,
		values.thinking,
	);

	const started_at = new Date().toISOString();

	console.error(
		`${cases.length * attempts * models.length} runs against real models; this bills your providers.`,
	);

	// The same file the terminal writes, unless --db names another. The
	// events are redacted as the terminal's are.
	using db = open_database(values.db && from_start(start, values.db));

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
			suite: values.suite ?? basename(cases_dir),
		},
		repo: workspace,
		tokens: defaults.tokens(workspace),
		...(values.rounds && { rounds: Number(values.rounds) }),
		...(values.timeout && {
			timeout_ms: Number(values.timeout) * 1000,
		}),
		keep: values.keep,
		kept: ({ dir, worktree }: { dir: string; worktree?: string }) =>
			console.error(
				worktree
					? `Kept ${dir}; remove its worktree with: git -C ${workspace} worktree remove --force ${worktree}`
					: `Kept ${dir}`,
			),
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

	const out = values.out
		? from_start(start, values.out)
		: join(
				defaults.results(workspace),
				`${started_at.replaceAll(':', '-')}.json`,
			);

	await write_results(
		{ version: 1, started_at, attempts, models, runs },
		out,
		summary_table(summarize_runs(runs)),
	);

	console.log(
		`Events: ${db.filename} (run ${options.observation.eval_run_id})`,
	);
}

/** `eval compare baseline.json candidate.json`. */
export async function compare_command(
	args: string[],
	start: string,
	help: string,
) {
	const [baseline, candidate] = args;

	if (!baseline || !candidate || args.length !== 2)
		throw new Error(help);

	console.log(
		comparison_text(
			compare(
				await read_results(start, baseline),
				await read_results(start, candidate),
			),
		),
	);
}
