import { replay_actions } from '@svarness/domain';
import type {
	ExtensionCaptureOptions,
	ExtensionReplayRequest,
} from '@svarness/domain/harness-api';
import {
	argv_schema,
	case_name_pattern,
	cases_folder,
} from '@svarness/eval-case';
import { parse_model_id } from '@svarness/model';
import { mkdir, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import * as v from 'valibot';
import { run_eval, type EvalDefaults } from '../eval-command.ts';

export type WorkflowHost = {
	workspace: string;
	current(): string | undefined;
	models(query: string): Promise<string>;
	inspect(turn?: number): string;
	capture(
		options: ExtensionCaptureOptions & { name: string },
		signal: AbortSignal,
	): Promise<string>;
	allow(signal: AbortSignal): Promise<boolean>;
	redact(text: string): string;
};

const positive = v.pipe(v.number(), v.safeInteger(), v.minValue(1));
const identifier = v.pipe(v.string(), v.regex(case_name_pattern));

const model_id = v.pipe(
	v.string(),
	v.check(
		(value) => value === 'current' || !!parse_model_id(value.trim()),
	),
);

const replay_request = v.strictObject({
	action: v.picklist(replay_actions),
	case_name: v.nullish(identifier),
	turn: v.nullish(positive),
	check: v.nullish(argv_schema),
	model_query: v.nullish(v.string()),
	models: v.nullish(v.pipe(v.array(model_id), v.minLength(1))),
	strategy: v.nullish(identifier),
	skill: v.nullish(identifier),
	attempts: v.nullish(positive),
	optimize: v.nullish(v.boolean()),
	cheaper: v.nullish(model_id),
	save_best: v.nullish(identifier),
	checkpoint: v.nullish(identifier),
	record_checkpoints: v.nullish(identifier),
} satisfies Record<
	keyof ExtensionReplayRequest,
	v.GenericSchema
>) satisfies v.GenericSchema<unknown, ExtensionReplayRequest>;

async function inventory(dir: string, kind: 'directory' | 'json') {
	const entries = await readdir(dir, { withFileTypes: true }).catch(
		(error) => {
			if (error.code === 'ENOENT') return [];
			throw error;
		},
	);

	return (
		entries
			.flatMap((entry) => {
				if (kind === 'directory' && entry.isDirectory())
					return [entry.name];

				if (
					kind === 'json' &&
					entry.isFile() &&
					entry.name.endsWith('.json')
				)
					return [entry.name.slice(0, -5)];

				return [];
			})
			.filter((name) => case_name_pattern.test(name))
			.sort()
			.slice(0, 30)
			.join(', ') || 'none'
	);
}

const checkpoint_root = (workspace: string) =>
	join(workspace, '.svarness', 'checkpoints');

const strategy_root = (workspace: string) =>
	join(workspace, '.svarness', 'strategies');

async function inspect_workflow(
	host: WorkflowHost,
	input: ExtensionReplayRequest,
) {
	const { workspace } = host;
	const root = checkpoint_root(workspace);

	const cases = input.checkpoint
		? join(root, input.checkpoint)
		: cases_folder(workspace);

	return [
		host.inspect(input.turn ?? undefined),
		`Cases: ${await inventory(cases, 'directory')}`,
		`Strategies: ${await inventory(strategy_root(workspace), 'json')}`,
		`Checkpoint sets: ${await inventory(root, 'directory')}`,
		`Current model: ${host.current() ?? 'not selected'}`,
		input.model_query != null &&
			(await host.models(input.model_query)),
	]
		.filter(Boolean)
		.join('\n');
}

function trial_args(
	host: WorkflowHost,
	input: ExtensionReplayRequest,
	name: string,
) {
	const args = [`--case=${name}`];

	const model = (id: string) => {
		if (id !== 'current') return id;
		const current = host.current();

		if (!current)
			throw new Error('Select a model or specify provider/model.');

		return current;
	};

	const root = checkpoint_root(host.workspace);

	if (input.checkpoint)
		args.push(`--cases=${join(root, input.checkpoint)}`);

	if (input.action === 'verify') return args;

	if (input.action === 'preview') args.push('--preview');
	args.push(`--attempts=${input.attempts ?? 1}`);

	for (const id of input.models ??
		(input.strategy ? [] : ['current']))
		args.push(`--model=${model(id)}`);

	if (input.strategy)
		args.push(
			`--strategy=${join(strategy_root(host.workspace), input.strategy + '.json')}`,
		);

	if (input.skill) args.push(`--skill=${input.skill}`);

	if (input.optimize) args.push('--optimize');

	if (input.cheaper) args.push(`--cheaper=${model(input.cheaper)}`);

	if (input.save_best) args.push(`--save-best=${input.save_best}`);

	if (input.record_checkpoints)
		args.push(
			`--checkpoints=${join(root, input.record_checkpoints)}`,
		);

	return args;
}

async function perform(
	host: WorkflowHost,
	defaults: EvalDefaults,
	input: ExtensionReplayRequest,
	signal: AbortSignal,
) {
	if (input.action === 'inspect')
		return inspect_workflow(host, input);
	const name = input.case_name;

	if (!name) throw new Error('A case name is required.');

	if (input.action === 'capture')
		return host.capture(
			{
				name,
				turn: input.turn ?? undefined,
				argv: input.check ?? undefined,
			},
			signal,
		);
	const args = trial_args(host, input, name);

	if (input.action !== 'preview' && !(await host.allow(signal)))
		throw new Error(
			'Not run. Project checks need a trusted workspace. See /trust.',
		);
	signal.throwIfAborted();

	if (input.action === 'run' && input.record_checkpoints)
		await mkdir(checkpoint_root(host.workspace), {
			recursive: true,
			mode: 0o700,
		});
	const lines: string[] = [];
	await run_eval(
		args,
		host.workspace,
		{ ...defaults, signal, report: (text) => lines.push(text) },
		'Check the case and models.',
		input.action === 'verify' ? 'verify' : 'run',
	);

	return lines.join('\n');
}

export function replay_service(
	host: WorkflowHost,
	defaults: EvalDefaults,
) {
	return async (
		request: ExtensionReplayRequest,
		signal: AbortSignal,
	) => {
		signal.throwIfAborted();
		const parsed = v.safeParse(replay_request, request);

		if (!parsed.success)
			throw new Error(
				'Invalid replay request: ' +
					parsed.issues
						.map((issue) => v.getDotPath(issue) ?? 'action')
						.join(', '),
			);

		return host.redact(
			await perform(host, defaults, parsed.output, signal),
		);
	};
}
