import {
	Conversation,
	type ChatModel,
	type ReplyEvent,
	type WorkspaceTools,
} from '@svarness/core';
import {
	create_command_runner,
	create_workspace_tools,
	run_check,
} from '@svarness/local';
import {
	observe_model,
	type ObservabilityStore,
} from '@svarness/observability';
import { cp, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { EvalCase } from './cases';
import type { CheckOutcome, RunRecord } from './results';

/** A model under test: its name in the results, and how to build it. */
export type ModelSource = {
	name: string;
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
	// Record each attempt's events and label its session.
	observation?: EvalObservation;
	// Tool rounds a turn may make before it is ended.
	rounds: number;
	// Wall-clock limit for the turn, and for each check.
	timeout_ms: number;
	// Keep the temp directory, for looking at what the model left.
	keep?: boolean;
	// Where temp directories go. Default: the system's.
	tmp?: string;
};

export const default_run_options: RunOptions = {
	rounds: 30,
	timeout_ms: 600_000,
};

type RequestReply = Extract<ReplyEvent, { type: 'request' }>;

/**
 * The model with the loop's own events recording, and no side requests
 * (suggestions, naming, compaction). A turn that reaches its round
 * limit ends with an error instead of waiting for someone to continue.
 */
function recording(
	model: ChatModel,
	requests: RequestReply[],
): ChatModel {
	return {
		reply: (input) =>
			model.reply({
				...input,
				on_round_limit: async () => false,
				on_event: (event) => {
					if (event.type === 'request') requests.push(event);
					input.on_event(event);
				},
			}),
		breakdown: (messages) => model.breakdown?.(messages),
	};
}

async function run_checks(
	dir: string,
	eval_case: EvalCase,
	timeout_ms: number,
): Promise<CheckOutcome[]> {
	const outcomes: CheckOutcome[] = [];

	for (const { name, argv } of eval_case.checks) {
		try {
			const result = await run_check(
				dir,
				argv,
				AbortSignal.timeout(timeout_ms),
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
	}

	return outcomes;
}

const total = (
	requests: readonly RequestReply[],
	field: (request: RequestReply) => number,
) => requests.reduce((sum, request) => sum + field(request), 0);

/**
 * One attempt: copy the fixture to a fresh directory, run the prompt
 * through the conversation loop in auto edit mode, then run every check
 * there. A turn that throws is recorded and its checks still run, so
 * this does not reject for a model or provider failure.
 */
export async function run_attempt(
	eval_case: EvalCase,
	attempt: number,
	source: ModelSource,
	options: RunOptions = default_run_options,
): Promise<RunRecord> {
	const dir = await mkdtemp(
		join(options.tmp ?? tmpdir(), `svarness-eval-${eval_case.name}-`),
	);

	const started = Date.now();
	const session_id = crypto.randomUUID();
	const requests: RequestReply[] = [];
	let error: string | undefined;

	try {
		await cp(eval_case.fixture, dir, { recursive: true });
		const tools = await create_workspace_tools(dir);

		const { observation } = options;

		observation?.store.label_eval_run({
			session_id,
			eval_run_id: observation.eval_run_id,
			suite: observation.suite,
			case_name: eval_case.name,
			attempt,
			model: source.name,
		});

		const conversation: Conversation = new Conversation({
			model: recording(
				observe_model(
					source.create(tools),
					{ observability: observation?.store },
					{
						// Stable across attempts; the temp directory is not.
						workspace: eval_case.fixture,
						session: () => session_id,
						messages: () => conversation.messages,
					},
				),
				requests,
			),
			writer: tools.writer,
			shell: create_command_runner({ cwd: dir }),
			mode: 'auto',
			rounds: () => options.rounds,
		});

		const timer = setTimeout(
			() => conversation.stop(),
			options.timeout_ms,
		);

		try {
			await conversation.send(eval_case.prompt);
			error = conversation.error;
		} finally {
			clearTimeout(timer);
			conversation.dispose();
		}
	} catch (thrown) {
		error = thrown instanceof Error ? thrown.message : String(thrown);
	}

	const duration_ms = Date.now() - started;

	try {
		const checks = await run_checks(
			dir,
			eval_case,
			options.timeout_ms,
		);

		return {
			case: eval_case.name,
			attempt,
			model: source.name,
			session_id,
			checks,
			passed: checks.every((check) => check.passed),
			rounds: requests.length,
			input_tokens: total(requests, (r) => r.input_tokens),
			output_tokens: total(requests, (r) => r.output_tokens),
			cache_read_tokens: total(requests, (r) => r.cache_read_tokens),
			cache_write_tokens: total(
				requests,
				(r) => r.cache_write_tokens,
			),
			cost_usd: total(requests, (r) => r.cost_usd),
			duration_ms,
			...(error !== undefined && { error }),
		};
	} finally {
		if (!options.keep)
			await rm(dir, { recursive: true, force: true });
	}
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

	return records;
}
