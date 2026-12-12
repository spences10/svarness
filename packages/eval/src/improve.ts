import {
	failures_of,
	not_worse_gate,
	results_cost,
	tuning_gate,
	type EvalFailure,
	type GateStep,
} from './gate.ts';
import {
	pattern_of,
	proposer_prompt,
	pull_request_body,
	type TriedChange,
} from './improve-text.ts';
import type { Results } from './results.ts';

export type Suite = 'tuning' | 'held-out';

/** What the proposer's svarness turn left behind. */
export type ProposerTurn = {
	reply: string;
	session_id: string;
	cost_usd: number;
	error?: string;
	// Failed tool calls in the proposer's own session: svarness bugs or
	// rough edges found by dogfooding.
	tool_errors: string[];
};

export type ArgvResult = { code: number; output: string };

/** Everything the loop does outside itself, injected so it can be tested. */
export type ImprovePorts = {
	// A worktree of `ref`; on a new branch when one is named, detached
	// otherwise.
	add_worktree(
		branch: string | undefined,
		ref: string,
	): Promise<string>;
	// Removes the worktree, and the branch too when one is named.
	remove_worktree(dir: string, branch?: string): Promise<void>;
	shell(dir: string, argv: readonly string[]): Promise<ArgvResult>;
	run_suite(
		dir: string,
		suite: Suite,
		model: string,
	): Promise<Results>;
	evidence(failures: readonly EvalFailure[]): Promise<string>;
	propose(dir: string, prompt: string): Promise<ProposerTurn>;
	open_pr(
		dir: string,
		branch: string,
		title: string,
		body: string,
	): Promise<string>;
	log(line: string): void;
};

export type ImproveOptions = {
	// The ref the changes start from, usually `main`.
	base: string;
	// The cheap model the tuning and held-out steps run on.
	model: string;
	// A second model that must not get worse, e.g. a subscription model.
	confirm?: string;
	rounds: number;
	run_id: string;
	// The harness-evals skill, given to the proposer.
	skill: string;
	// Open a pull request for a kept change; otherwise keep the branch.
	pr: boolean;
};

export type RoundRecord = {
	round: number;
	branch: string;
	pattern: string;
	steps: GateStep[];
	kept: boolean;
	cost_usd: number;
	proposer: ProposerTurn;
};

export type ImproveRun = {
	rounds: RoundRecord[];
	kept?: { branch: string; pull_request?: string };
	// The cheap model's eval runs and the proposer; confirm-model runs
	// are not counted (a subscription).
	cost_usd: number;
	// Set when the run stopped before any round.
	stopped?: string;
};

type Baseline = {
	tuning: Results;
	held_out: Results;
	confirm?: Results;
};

async function prepare(ports: ImprovePorts, dir: string) {
	const install = await ports.shell(dir, [
		'pnpm',
		'install',
		'--frozen-lockfile',
	]);

	if (install.code !== 0)
		throw new Error(
			`pnpm install failed in ${dir}:\n${install.output}`,
		);
}

async function baseline_of(
	ports: ImprovePorts,
	options: ImproveOptions,
): Promise<Baseline> {
	const dir = await ports.add_worktree(undefined, options.base);

	try {
		await prepare(ports, dir);
		ports.log(
			`Baseline: tuning and held-out suites on ${options.model}`,
		);

		return {
			tuning: await ports.run_suite(dir, 'tuning', options.model),
			held_out: await ports.run_suite(dir, 'held-out', options.model),
			...(options.confirm && {
				confirm: await ports.run_suite(
					dir,
					'tuning',
					options.confirm,
				),
			}),
		};
	} finally {
		await ports.remove_worktree(dir);
	}
}

// Check and test the change, then the eval steps in order; stop at the
// first failure, since later steps cost more.
async function gate(
	ports: ImprovePorts,
	dir: string,
	options: ImproveOptions,
	baseline: Baseline,
): Promise<{ steps: GateStep[]; cost_usd: number }> {
	const steps: GateStep[] = [];
	let cost_usd = 0;

	const changed = await ports.shell(dir, [
		'git',
		'status',
		'--porcelain',
	]);

	if (!changed.output.trim()) {
		steps.push({
			name: 'a change was made',
			passed: false,
			detail: 'The proposer left no changes.',
		});

		return { steps, cost_usd };
	}

	for (const argv of [
		['pnpm', 'run', 'check'],
		['pnpm', 'run', 'test'],
	]) {
		const result = await ports.shell(dir, argv);
		steps.push({
			name: argv.join(' '),
			passed: result.code === 0,
			detail: result.output.slice(-4000),
		});

		if (result.code !== 0) return { steps, cost_usd };
	}

	const tuning = await ports.run_suite(dir, 'tuning', options.model);
	cost_usd += results_cost(tuning);
	steps.push(tuning_gate(baseline.tuning, tuning, options.model));

	if (!steps.at(-1)!.passed) return { steps, cost_usd };

	const held_out = await ports.run_suite(
		dir,
		'held-out',
		options.model,
	);

	cost_usd += results_cost(held_out);
	steps.push(
		not_worse_gate(
			`held-out suite on ${options.model}`,
			baseline.held_out,
			held_out,
		),
	);

	if (!steps.at(-1)!.passed || !options.confirm || !baseline.confirm)
		return { steps, cost_usd };

	const confirm = await ports.run_suite(
		dir,
		'tuning',
		options.confirm,
	);

	steps.push(
		not_worse_gate(
			`tuning suite on ${options.confirm}`,
			baseline.confirm,
			confirm,
		),
	);

	return { steps, cost_usd };
}

async function commit_change(
	ports: ImprovePorts,
	dir: string,
	branch: string,
	pattern: string,
) {
	for (const argv of [
		['git', 'add', '-A'],
		['git', 'commit', '-q', '-m', pattern],
	]) {
		try {
			const result = await ports.shell(dir, argv);

			if (result.code !== 0)
				throw new Error(`exit ${result.code}: ${result.output}`);
		} catch (error) {
			const detail =
				error instanceof Error ? error.message : String(error);

			throw new Error(
				`git ${argv[1]} failed: ${detail}\nRecover the changes in ${dir} (branch ${branch}).`,
				{ cause: error },
			);
		}
	}
}

async function publish_change(
	ports: ImprovePorts,
	dir: string,
	record: RoundRecord,
	options: ImproveOptions,
) {
	const { branch } = record;

	if (!options.pr) return { branch };

	const body = pull_request_body(
		record.pattern,
		record.proposer.reply,
		record.steps,
		record.proposer.tool_errors,
	);

	return {
		branch,
		pull_request: await ports.open_pr(
			dir,
			branch,
			record.pattern,
			body,
		),
	};
}

/**
 * One improvement run: a baseline, then up to `rounds` proposals, each in
 * its own worktree and gated. Stops at the first change that passes.
 */
export async function improve(
	ports: ImprovePorts,
	options: ImproveOptions,
): Promise<ImproveRun> {
	const baseline = await baseline_of(ports, options);

	let cost_usd =
		results_cost(baseline.tuning) + results_cost(baseline.held_out);

	const failures = failures_of(baseline.tuning);

	if (!failures.length)
		return {
			rounds: [],
			cost_usd,
			stopped:
				'Every tuning run passed: add harder cases before improving the harness.',
		};

	const evidence = await ports.evidence(failures);
	const rounds: RoundRecord[] = [];
	const tried: TriedChange[] = [];

	for (let round = 1; round <= options.rounds; round++) {
		const branch = `improve/${options.run_id}-${round}`;
		const dir = await ports.add_worktree(branch, options.base);
		let cleanup: 'discard' | 'recover' | 'committed' = 'discard';

		try {
			await prepare(ports, dir);
			ports.log(`Round ${round}: proposing`);

			const proposer = await ports.propose(
				dir,
				proposer_prompt(evidence, tried, options.skill),
			);

			const pattern = pattern_of(proposer.reply);
			ports.log(`Round ${round}: ${pattern}`);
			const result = await gate(ports, dir, options, baseline);
			const round_cost = result.cost_usd + proposer.cost_usd;
			cost_usd += round_cost;
			const failed = result.steps.find((step) => !step.passed);

			if (!failed) {
				cleanup = 'recover';
				await commit_change(ports, dir, branch, pattern);
				cleanup = 'committed';
			}

			const record = {
				round,
				branch,
				pattern,
				steps: result.steps,
				kept: cleanup === 'committed',
				cost_usd: round_cost,
				proposer,
			};

			rounds.push(record);

			if (!failed)
				return {
					rounds,
					cost_usd,
					kept: await publish_change(ports, dir, record, options),
				};

			tried.push({ pattern, reason: `failed ${failed.name}` });
		} finally {
			if (cleanup !== 'recover')
				await ports.remove_worktree(
					dir,
					cleanup === 'discard' ? branch : undefined,
				);
		}
	}

	return { rounds, cost_usd };
}
