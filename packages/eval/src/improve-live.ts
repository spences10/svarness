import { spawn } from 'node:child_process';
import type { Readable } from 'node:stream';
import type { ObservabilityStore } from '@svarness/observability';
import type { Database } from '@svarness/sqlite';
import { open_eval_store } from './observe.ts';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as v from 'valibot';
import type { EvalFailure } from './gate.ts';
import type {
	ArgvResult,
	ImprovePorts,
	ProposerTurn,
	Suite,
} from './improve.ts';
import { results_schema } from './results.ts';
import type { ModelSource } from './run.ts';
import { headless_turn } from './turn.ts';

// Output kept from a command, for the gate's detail and errors.
const max_output = 20_000;

// The proposer may need many tool rounds and a long time: it reads the
// repo, edits, and runs the checks.
const proposer_rounds = 120;
const proposer_timeout_ms = 45 * 60_000;

export async function run_argv(
	dir: string,
	argv: readonly string[],
	env?: Record<string, string>,
): Promise<ArgvResult> {
	const child = spawn(argv[0]!, argv.slice(1), {
		cwd: dir,
		stdio: ['ignore', 'pipe', 'pipe'],
		...(env && { env: { ...process.env, ...env } }),
	});

	const text = (stream: Readable) =>
		stream
			.setEncoding('utf8')
			.toArray()
			.then((parts) => parts.join(''));

	const [out, err, code] = await Promise.all([
		text(child.stdout),
		text(child.stderr),
		new Promise<number>((resolve, reject) => {
			child.once('error', reject);
			child.once('close', (exit) => resolve(exit ?? 1));
		}),
	]);

	return { code, output: `${out}${err}`.slice(-max_output) };
}

async function must(dir: string, argv: readonly string[]) {
	const result = await run_argv(dir, argv);

	if (result.code !== 0)
		throw new Error(`${argv.join(' ')} failed:\n${result.output}`);

	return result.output;
}

// What a failed run did: its failed spans with their error text and
// arguments, and the last few calls before the turn ended.
function run_evidence(
	store: ObservabilityStore,
	failure: EvalFailure,
) {
	const head = `## ${failure.case} (attempt ${failure.attempt}): failed ${failure.failed_checks.join(', ') || 'no check'}${failure.error ? `; turn error: ${failure.error}` : ''}`;

	if (!failure.session_id) return head;
	const trace = store.trace(failure.session_id);

	const spans = trace.prompts
		.flatMap((prompt) => prompt.runs.flatMap((run) => run.spans))
		.filter((span) => span.kind !== 'request');

	const lines = spans.slice(-8).map((span) => {
		const detail = store.span(failure.session_id!, span.id);
		const args = detail?.arguments?.slice(0, 300) ?? '';

		const error = span.failed
			? ` FAILED: ${span.error_text?.slice(0, 300) ?? ''}`
			: '';

		return `- ${span.name} ${args.replaceAll('\n', ' ')}${error}`;
	});

	return `${head}\nLast tool calls:\n${lines.join('\n') || '- none'}`;
}

export type LiveConfig = {
	repo: string;
	db: Database;
	proposer: ModelSource;
	eval_run_id: string;
	base: string;
	log: (line: string) => void;
};

async function add_worktree(
	repo: string,
	branch: string | undefined,
	ref: string,
) {
	const dir = await mkdtemp(join(tmpdir(), 'svarness-improve-'));
	await rm(dir, { recursive: true });
	const target = branch ? ['-b', branch] : ['--detach'];
	await must(repo, [
		'git',
		'worktree',
		'add',
		'-q',
		...target,
		dir,
		ref,
	]);

	return dir;
}

async function remove_worktree(
	repo: string,
	dir: string,
	branch?: string,
) {
	await run_argv(repo, ['git', 'worktree', 'remove', '--force', dir]);

	if (branch) await run_argv(repo, ['git', 'branch', '-D', branch]);
}

// Runs the worktree's own runner, so the candidate harness is what is
// measured. PWD is where its relative paths start.
async function run_suite(
	config: LiveConfig,
	dir: string,
	suite: Suite,
	model: string,
) {
	const out = join(
		await mkdtemp(join(tmpdir(), 'svarness-improve-results-')),
		'results.json',
	);

	const argv = ['pnpm', 'run', 'eval', 'run'];
	const cases = `packages/eval/cases/${suite}`;

	const flags = [
		'--model',
		model,
		'--cases',
		cases,
		'--out',
		out,
		'--db',
		config.db.filename,
	];

	const result = await run_argv(dir, [...argv, ...flags], {
		PWD: dir,
	});

	if (result.code !== 0)
		throw new Error(`eval run failed in ${dir}:\n${result.output}`);

	config.log(result.output.trim().split('\n').slice(-6).join('\n'));

	return v.parse(
		results_schema,
		JSON.parse(await readFile(out, 'utf8')),
	);
}

// The proposer's failed tool calls: svarness rough edges it ran into.
function tool_errors_of(
	store: ObservabilityStore,
	session_id: string,
) {
	return store
		.trace(session_id)
		.prompts.flatMap((prompt) =>
			prompt.runs.flatMap((run) => run.spans),
		)
		.filter((span) => span.failed && span.kind !== 'request')
		.map((span) => {
			const first = (span.error_text ?? '').split('\n')[0] ?? '';

			return `${span.name}: ${first.slice(0, 200)}`;
		});
}

async function propose(
	config: LiveConfig,
	store: ObservabilityStore,
	dir: string,
	prompt: string,
): Promise<ProposerTurn> {
	const session_id = crypto.randomUUID();

	store.label_eval_run({
		session_id,
		eval_run_id: config.eval_run_id,
		suite: 'proposer',
		case_name: 'improve',
		attempt: 1,
		model: config.proposer.name,
	});

	const turn = await headless_turn(dir, prompt, config.proposer, {
		rounds: proposer_rounds,
		timeout_ms: proposer_timeout_ms,
		session_id,
		store,
		workspace_label: config.repo,
	});

	return {
		reply: turn.reply,
		session_id,
		cost_usd: turn.requests.reduce(
			(sum, item) => sum + item.cost_usd,
			0,
		),
		tool_errors: tool_errors_of(store, session_id),
		...(turn.error !== undefined && { error: turn.error }),
	};
}

async function open_pr(
	base: string,
	dir: string,
	branch: string,
	title: string,
	body: string,
) {
	await must(dir, ['git', 'push', '-q', '-u', 'origin', branch]);

	const file = join(
		await mkdtemp(join(tmpdir(), 'svarness-improve-pr-')),
		'body.md',
	);

	await writeFile(file, body);
	const target = ['--base', base, '--head', branch, '--title', title];
	const argv = ['gh', 'pr', 'create', ...target, '--body-file', file];

	return (await must(dir, argv)).trim();
}

/** The ports against git, pnpm, the model provider and GitHub. */
export function live_ports(config: LiveConfig): ImprovePorts {
	if (config.db.filename === ':memory:')
		throw new Error(
			'eval improve needs a database file shared with its worktrees. Use --db file.',
		);

	const store = open_eval_store(config.db);

	return {
		add_worktree: (branch, ref) =>
			add_worktree(config.repo, branch, ref),
		remove_worktree: (dir, branch) =>
			remove_worktree(config.repo, dir, branch),
		shell: (dir, argv) => run_argv(dir, argv),
		run_suite: (dir, suite, model) =>
			run_suite(config, dir, suite, model),
		evidence: async (failures) =>
			failures
				.map((failure) => run_evidence(store, failure))
				.join('\n\n'),
		propose: (dir, prompt) => propose(config, store, dir, prompt),
		open_pr: (dir, branch, title, body) =>
			open_pr(config.base, dir, branch, title, body),
		log: config.log,
	};
}
