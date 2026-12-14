import { workflow_tool_name, type ExtraTool } from '@svarness/domain';
import {
	argv_schema,
	case_name_pattern,
	cases_folder,
} from '@svarness/eval-case';
import { env_selection } from '@svarness/model';
import { mkdir, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import * as v from 'valibot';
import { run_eval, type EvalDefaults } from './eval-command.ts';

export type WorkflowHost = {
	workspace: string;
	current(): string | undefined;
	models(query: string): Promise<string>;
	inspect(turn?: number): string;
	capture(options: {
		name: string;
		turn?: number;
		argv?: string[];
	}): Promise<string>;
	allow(signal: AbortSignal): Promise<boolean>;
	redact(text: string): string;
};

const actions = [
	'inspect',
	'capture',
	'verify',
	'preview',
	'run',
] as const;

const positive = v.pipe(v.number(), v.safeInteger(), v.minValue(1));
const identifier = v.pipe(v.string(), v.regex(case_name_pattern));

const model_id = v.pipe(
	v.string(),
	v.check((value) => value === 'current' || !!env_selection(value)),
);

const workflow_input = v.strictObject({
	action: v.picklist(actions),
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
});

type WorkflowInput = v.InferOutput<typeof workflow_input>;

const named = (description: string) => ({
	type: 'string',
	pattern: case_name_pattern.source,
	description,
});

const properties = {
	action: { type: 'string', enum: actions },
	case_name: named(
		'One case. Required except for inspect. Choose a new name for capture.',
	),
	turn: {
		type: 'integer',
		minimum: 1,
		description:
			'Earlier user turn for inspect or capture. Default: latest eligible edit.',
	},
	check: {
		type: 'array',
		items: { type: 'string' },
		description:
			'Capture only: acceptance command as argv, not a shell string. Choose a check that fails before the fix.',
	},
	model_query: {
		type: 'string',
		description: 'Inspect: find configured models by ID or name.',
	},
	models: {
		type: 'array',
		items: { type: 'string' },
		description:
			'Provider/model IDs or current. Repeat for a comparison.',
	},
	strategy: named(
		'Name of a .svarness/strategies/<name>.json file, without extension.',
	),
	skill: named(
		'Apply a visible skill to plain models. For a team set it inside the strategy.',
	),
	attempts: {
		type: 'integer',
		minimum: 1,
		description: 'Attempts per setup; default 1.',
	},
	optimize: {
		type: 'boolean',
		description:
			'Requires strategy. Also try removing one step, skill, instruction or shell tool at a time.',
	},
	cheaper: {
		type: 'string',
		description:
			'Try this replacement provider/model for each role when optimizing.',
	},
	save_best: named(
		'Only if requested: export a clear winner as a new project skill.',
	),
	checkpoint: named(
		'Read the selected case from this saved checkpoint set instead.',
	),
	record_checkpoints: named(
		'Only if requested: new set for first failed tool rounds.',
	),
};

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
	input: WorkflowInput,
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

// Use the CLI's parser and runner, not a shell. Only names in this project
// are accepted; trust, workspace, output and billing settings are not flags
// the model can override.
function trial_args(
	host: WorkflowHost,
	input: WorkflowInput,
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
	input: WorkflowInput,
	signal: AbortSignal,
) {
	if (input.action === 'inspect')
		return inspect_workflow(host, input);
	const name = input.case_name;

	if (!name)
		throw new Error(
			'Choose one case_name. Use inspect to find saved cases.',
		);

	if (input.action === 'capture')
		return host.capture({
			name,
			turn: input.turn ?? undefined,
			argv: input.check ?? undefined,
		});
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
		'Check the case and models, or inspect available workflows.',
		input.action === 'verify' ? 'verify' : 'run',
	);

	return lines.join('\n');
}

export function experiment_tool(
	host: WorkflowHost,
	defaults: EvalDefaults,
): ExtraTool {
	return {
		name: workflow_tool_name,
		description:
			'Inspect session failures, earlier turns and project cases. Capture an earlier edit as a replay. Verify runs checks only. Preview compares plans without execution. Only run makes paid model calls; use it only when the user requests a run.',
		parameters: {
			type: 'object',
			properties,
			required: ['action'],
			additionalProperties: false,
		},
		async run(args, signal) {
			signal.throwIfAborted();
			const parsed = v.safeParse(workflow_input, args);

			if (!parsed.success)
				return {
					text:
						'Invalid workflow arguments: ' +
						parsed.issues
							.map((issue) => v.getDotPath(issue) ?? 'action')
							.join(', '),
					is_error: true,
				};

			try {
				const input = parsed.output;

				const text = host.redact(
					await perform(host, defaults, input, signal),
				);

				return {
					text,
					...(input.action === 'run' && {
						shown: `Workflow trial · ${input.case_name} · results in .svarness/eval-results/`,
					}),
				};
			} catch (error) {
				signal.throwIfAborted();

				return {
					is_error: true,
					text: host.redact(
						error instanceof Error ? error.message : String(error),
					),
				};
			}
		},
	};
}
