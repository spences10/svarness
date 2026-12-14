import type { ChatModel, WorkspaceTools } from '@svarness/domain';
import { run_check } from '@svarness/local';
import type { ObservabilityStore } from '@svarness/observability';
import { cp, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import type { CaseStart, EvalCase } from './cases.ts';
import type { CheckpointRecorder } from './checkpoint.ts';
import type { CheckOutcome, RunRecord } from './results.ts';
import { strategy_turn, type ActiveStep } from './strategy-turn.ts';
import { request_totals } from './turn.ts';

/** A model under test: its name in the results, and how to build it. */
export type ModelSource = {
	name: string;
	strategy?: ActiveStep[];
	// Called once per attempt with that attempt's workspace tools.
	create(tools: WorkspaceTools): ChatModel;
};

/** Where an eval run's events go, and what labels them. */
export type EvalObservation = {
	store: ObservabilityStore;
	// One per `run_all`; every attempt of the run carries it.
	eval_run_id: string;
	suite: string;
};

export type RunOptions = {
	// Cancel the entire run, not just the current command or turn.
	signal?: AbortSignal;
	// Record each attempt's events and label its session.
	observation?: EvalObservation;
	checkpoint?: CheckpointRecorder;
	notice?: (text: string) => void;
	// Tool rounds a turn may make before it is ended.
	rounds: number;
	// Wall-clock limit for the turn, and for each check.
	timeout_ms: number;
	// Keep the temp directory, for looking at what the model left.
	keep?: boolean;
	// Hears each kept attempt: its directory, and the worktree it is in
	// when that is registered in the project's repository.
	kept?: (kept: { dir: string; worktree?: string }) => void;
	// Where temp directories go. Default: the system's.
	tmp?: string;
	// The project's folder, whose git repository a `base` case is checked
	// out from. Also the workspace the events name for such a case.
	repo?: string;
	// What `{checks}` and `{bin}` in a check's argv stand for.
	tokens?: CheckTokens;
};

export type CheckTokens = { checks: string; bin: string };

export const default_run_options: RunOptions = {
	rounds: 30,
	timeout_ms: 600_000,
};

// This repository's shared check scripts and own binaries (tsc, vp),
// for `{checks}` and `{bin}` in a check's argv: checks run in a temp
// copy with no node_modules of its own.
export const repo_tokens: CheckTokens = {
	checks: resolve(import.meta.dirname, '..', 'checks'),
	bin: resolve(
		import.meta.dirname,
		'..',
		'..',
		'..',
		'node_modules',
		'.bin',
	),
};

// Names the file holding the turn's final reply, for the checks.
const reply_env = 'SVARNESS_EVAL_REPLY';

const expand_tokens = (
	arg: string,
	eval_case: EvalCase,
	tokens: CheckTokens,
) =>
	arg
		.replaceAll('{case}', eval_case.dir)
		.replaceAll('{checks}', tokens.checks)
		.replaceAll('{bin}', tokens.bin);

function command_signal({ timeout_ms, signal }: RunOptions) {
	const timeout = AbortSignal.timeout(timeout_ms);

	return signal ? AbortSignal.any([signal, timeout]) : timeout;
}

async function run_checks(
	dir: string,
	eval_case: EvalCase,
	options: RunOptions,
	env: Readonly<Record<string, string>>,
): Promise<CheckOutcome[]> {
	const outcomes: CheckOutcome[] = [];
	const tokens = options.tokens ?? repo_tokens;

	for (const { name, argv } of eval_case.checks) {
		try {
			const result = await run_check(
				dir,
				argv.map((arg) => expand_tokens(arg, eval_case, tokens)),
				command_signal(options),
				env,
			);

			outcomes.push({
				name,
				passed: result.exitCode === 0,
				exit_code: result.exitCode,
			});
		} catch {
			// The command could not start.
			outcomes.push({ name, passed: false, exit_code: null });
		}

		// A killed command resolves with a null exit code. Cancellation rejects.
		options.signal?.throwIfAborted();
	}

	return outcomes;
}

async function must_run(
	dir: string,
	argv: readonly string[],
	options: RunOptions,
	what: string,
) {
	const result = await run_check(dir, argv, command_signal(options));

	if (result.exitCode !== 0)
		throw new Error(`${what}: ${result.command}\n${result.output}`);

	return result.output;
}

/**
 * A detached worktree of the project's repository at the case's commit,
 * with the case's patch applied. Returns the project's folder in it:
 * the worktree's root, or the same subfolder the workspace is in below
 * the repository's root. A commit the repository does not have fails
 * here, so only this case's attempt errors.
 */
async function check_out_base(
	tree: string,
	start: Extract<CaseStart, { kind: 'base' }>,
	options: RunOptions,
) {
	const { repo } = options;

	if (!repo) throw new Error('A base case needs a project folder.');

	const prefix = await must_run(
		repo,
		['git', 'rev-parse', '--show-prefix'],
		options,
		'Checkout failed',
	);

	await must_run(
		repo,
		['git', 'worktree', 'add', '-q', '--detach', tree, start.commit],
		options,
		'Checkout failed',
	);

	// A patch from `git diff` names paths from the repository's root.
	if (start.patch)
		await must_run(
			tree,
			['git', 'apply', start.patch],
			options,
			'Patch failed',
		);

	return join(tree, prefix.trim());
}

/**
 * Makes the attempt's directory from the case's start (the fixture
 * copied into `root/workspace`, or the commit checked out into
 * `root/tree`), runs the case's setup commands there, and returns it.
 * `made` hears the worktree the moment it exists, so it is removed even
 * when a later step fails.
 */
async function prepare_workspace(
	root: string,
	eval_case: EvalCase,
	options: RunOptions,
	made: (dir: string, worktree?: string) => void,
) {
	const { start } = eval_case;
	let dir = join(root, 'workspace');

	if (start.kind === 'fixture') {
		await cp(start.dir, dir, {
			recursive: true,
			filter:
				options.signal &&
				(() => {
					options.signal?.throwIfAborted();

					return true;
				}),
		});
		made(dir);
	} else {
		const tree = join(root, 'tree');
		made(tree, tree);
		dir = await check_out_base(tree, start, options);
		made(dir, tree);
	}

	for (const argv of eval_case.setup)
		await must_run(dir, argv, options, 'Setup failed');

	return dir;
}

/** The checks, with the turn's reply in a file they find by variable. */
async function run_checks_on_turn(
	dir: string,
	eval_case: EvalCase,
	options: RunOptions,
	reply: { path: string; text: string },
) {
	options.signal?.throwIfAborted();
	await writeFile(reply.path, reply.text);

	return run_checks(dir, eval_case, options, {
		[reply_env]: reply.path,
	});
}

/** Unregisters the worktree from the repository; a no-op when it never was made. */
async function remove_worktree(repo: string, dir: string) {
	await run_check(repo, [
		'git',
		'worktree',
		'remove',
		'--force',
		// An interrupted `worktree add` can leave our temporary tree locked.
		'--force',
		dir,
	]).catch(() => undefined);
}

/** Check a fresh workspace. Without a turn, checks see the start state and an empty reply. */
export async function run_case(
	eval_case: EvalCase,
	options: RunOptions,
	run_turn?: (
		dir: string,
		check: (reply: string) => Promise<CheckOutcome[]>,
	) => ReturnType<typeof strategy_turn>,
) {
	const { signal } = options;
	signal?.throwIfAborted();

	const root = await mkdtemp(
		join(options.tmp ?? tmpdir(), `svarness-eval-${eval_case.name}-`),
	);

	let dir = join(root, 'workspace');
	// The worktree of a `base` case, registered in the project's repository.
	let worktree: string | undefined;

	// Keep the reply outside the workspace, so checks on the files do not see it.
	const check = (text: string) =>
		run_checks_on_turn(dir, eval_case, options, {
			path: join(root, 'reply.txt'),
			text,
		});

	const started = Date.now();
	let turn: Awaited<ReturnType<typeof strategy_turn>> | undefined;
	let error: string | undefined;

	try {
		try {
			dir = await prepare_workspace(
				root,
				eval_case,
				options,
				(made, tree) => {
					dir = made;
					worktree = tree;
				},
			);
			signal?.throwIfAborted();
			turn = await run_turn?.(dir, check);
			error = turn?.error;
		} catch (thrown) {
			signal?.throwIfAborted();

			// A run scores what was left. Verification needs a valid start.
			if (!run_turn) throw thrown;
			error =
				thrown instanceof Error ? thrown.message : String(thrown);
		}

		const duration_ms = Date.now() - started;
		const checks = turn?.checked ?? (await check(turn?.reply ?? ''));

		return { turn, checks, duration_ms, error };
	} finally {
		if (options.keep && !signal?.aborted)
			options.kept?.({ dir, worktree });
		else {
			if (worktree && options.repo)
				await remove_worktree(options.repo, worktree);

			await rm(root, { recursive: true, force: true });
		}

		signal?.throwIfAborted();
	}
}

/** One model attempt. A turn that throws is recorded and its checks still run. */
export async function run_attempt(
	eval_case: EvalCase,
	attempt: number,
	source: ModelSource,
	options: RunOptions = default_run_options,
): Promise<RunRecord> {
	const session_id = crypto.randomUUID();
	const { observation, checkpoint } = options;

	const { turn, checks, duration_ms, error } = await run_case(
		eval_case,
		options,
		(dir, check) => {
			observation?.store.label_eval_run({
				session_id,
				eval_run_id: observation.eval_run_id,
				suite: observation.suite,
				case_name: eval_case.name,
				attempt,
				model: source.name,
			});

			return strategy_turn(
				dir,
				eval_case.prompt,
				source,
				{
					rounds: options.rounds,
					timeout_ms: options.timeout_ms,
					signal: options.signal,
					notice: options.notice,
					session_id,
					...(observation && { store: observation.store }),
					...(checkpoint && {
						on_round: (round: readonly unknown[]) =>
							checkpoint(eval_case, dir, round, session_id),
					}),
					// Stable across attempts; the temp directory is not.
					workspace_label:
						eval_case.start.kind === 'fixture'
							? eval_case.start.dir
							: (options.repo ?? eval_case.dir),
				},
				check,
			);
		},
	);

	return {
		case: eval_case.name,
		attempt,
		model: source.name,
		session_id,
		checks,
		passed: checks.every((check) => check.passed),
		...request_totals(turn?.requests ?? []),
		duration_ms,
		...(turn?.steps && { steps: turn.steps }),
		...(error !== undefined && { error }),
	};
}

/**
 * Every case, attempt and model, one run at a time so a provider's
 * rate limit is not hit by the runner itself. `on_run` hears each
 * record as it lands.
 */
export async function run_all(
	cases: readonly EvalCase[],
	sources: readonly ModelSource[],
	attempts: number,
	options: RunOptions = default_run_options,
	on_run?: (record: RunRecord) => void,
): Promise<RunRecord[]> {
	const records: RunRecord[] = [];

	for (const source of sources)
		for (const eval_case of cases)
			for (let attempt = 1; attempt <= attempts; attempt++) {
				const record = await run_attempt(
					eval_case,
					attempt,
					source,
					options,
				);

				records.push(record);
				on_run?.(record);
			}

	options.signal?.throwIfAborted();

	return records;
}
