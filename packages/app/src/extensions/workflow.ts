import type { Conversation } from '@svarness/core';
import type {
	ExtensionCaptureIndices,
	ExtensionCaptureOptions,
	ExtensionCaptureToken,
	ExtensionContext,
	HarnessApi,
	ExtensionReplayRequest,
	ExtensionSlashCommand,
	ExtensionTool,
} from '@svarness/domain/harness-api';
import { replay_actions } from '@svarness/domain';
import { case_name_pattern } from '@svarness/eval-case';
import type { ModelAccess } from '@svarness/model';
import { model_history_text } from '@svarness/observability';
import * as v from 'valibot';
import {
	capture_turn,
	eval_turns,
	save_requested_case,
	replay_turns,
} from '../commands/eval-capture.ts';
import { workflow_trace } from '../commands/workflow-trace.ts';
import type { AppServices } from '../services.ts';
import type { RegisteredTools } from './registered-tools.ts';
import { configured_models } from './session.ts';
import type { LiveContext } from './types.ts';

async function available_models(access: ModelAccess, query: string) {
	const terms = query.toLowerCase().split(/\s+/);
	const models = await configured_models(access);

	const matches = models
		.filter(({ provider, id, name }) => {
			const text = `${provider}/${id} ${name}`.toLowerCase();

			return terms.every((t) => text.includes(t));
		})
		.map(({ provider, id, name }) => `${name}: ${provider}/${id}`);

	return [
		`${matches.length} matching configured models. Narrow model_query for more.`,
		...matches.slice(0, 20),
	].join('\n');
}

function workflow_host(
	{ cwd, trust }: LiveContext,
	session: NonNullable<LiveContext['workflow']>,
) {
	return {
		workspace: cwd,
		current() {
			const { provider, model } =
				session.settings.model_override ??
				session.settings.session_model.value;

			return provider && model ? `${provider}/${model}` : undefined;
		},
		models: (query: string) =>
			available_models(session.access, query),
		inspect(turn?: number) {
			const trace = session.trace?.();

			return [
				trace && workflow_trace(trace, turn),
				session.chat && replay_turns(session.chat),
			]
				.filter(Boolean)
				.join('\n');
		},
		async capture(
			options: Parameters<typeof capture_turn>[2],
			signal: AbortSignal,
		) {
			if (!session.chat?.can_write)
				throw new Error('Cannot capture changes in this session.');

			return capture_turn(session.chat, cwd, options, signal);
		},
		async allow(signal: AbortSignal) {
			if (!session.chat?.can_run || !trust) return false;

			return trust.allow(
				'Replay setup and checks run commands as you.',
				signal,
			);
		},
		redact: (text: string) => session.chat?.redact?.(text) ?? text,
	};
}

export function create_workflow(
	evals: {
		project_advice(workspace: string, name?: string): Promise<string>;
		session_workflow(
			host: ReturnType<typeof workflow_host>,
			access: ModelAccess,
		): (
			request: ExtensionReplayRequest,
			signal: AbortSignal,
		) => Promise<string>;
	},
	live: LiveContext,
) {
	if (!live.workflow) return;
	const session = live.workflow;
	const host = workflow_host(live, session);
	const perform = evals.session_workflow(host, session.access);

	return (
		tools: RegisteredTools,
	): NonNullable<HarnessApi['replay']> => ({
		bind({ tool, advice, parse, shown }) {
			const run: ExtensionTool['run'] = async (input, signal) => {
				signal.throwIfAborted();

				try {
					const args = structuredClone(input);
					const { action } = args;
					const request = structuredClone(parse(args));

					if ('problem' in request) throw new Error(request.problem);

					// The requested action is what the command checks and hooks saw.
					if (request.action !== action)
						throw new Error('Replay action changed.');

					const text = await perform(request, signal);
					signal.throwIfAborted();
					const label = shown?.(request);

					return {
						text,
						...(label && { shown: host.redact(label) }),
					};
				} catch (error) {
					signal.throwIfAborted();

					const text =
						error instanceof Error ? error.message : String(error);

					return { is_error: true, text: host.redact(text) };
				}
			};

			return tools.bind_replay(tool, advice, run);
		},
		actions: replay_actions,
		case_name_pattern: case_name_pattern.source,
		get model_history() {
			const { log } = session;

			if (log)
				return () =>
					host.redact(
						model_history_text(log.model_history(host.workspace)),
					);
		},
		async eval_advice(name) {
			try {
				return host.redact(
					await evals.project_advice(host.workspace, name),
				);
			} catch (error) {
				throw new Error(
					host.redact(
						error instanceof Error ? error.message : String(error),
					),
				);
			}
		},
	});
}

function capture_tokens(text: string) {
	const tokens: ExtensionCaptureToken[] = [];
	let raw = '';
	let value = '';
	let quote = '';

	for (const char of text) {
		if (quote) {
			if (char === quote) quote = '';
			else value += char;
		} else if (char === '"' || char === "'") quote = char;
		else if (/\s/.test(char)) {
			if (raw) tokens.push(Object.freeze({ raw, value }));
			raw = value = '';
			continue;
		} else if (char === '\\') {
			throw new Error('Quote literal backslashes.');
		} else value += char;
		raw += char;
	}

	if (quote) throw new Error('Unclosed quote in command arguments.');

	if (raw) tokens.push(Object.freeze({ raw, value }));

	return Object.freeze(tokens);
}

const index = v.optional(
	v.pipe(v.number(), v.safeInteger(), v.minValue(0)),
);

const capture_indices = v.strictObject({
	name_index: index,
	turn_index: index,
	argv_index: index,
}) satisfies v.GenericSchema<unknown, ExtensionCaptureIndices>;

function capture_request(
	capture: ExtensionSlashCommand['capture'],
	args: string,
): ExtensionCaptureOptions | undefined {
	if (!capture) return;
	const input = args.trim();
	const action = input.split(/\s/, 1)[0];

	if (action !== capture.action) return;

	const tokens = capture_tokens(input.slice(action.length));
	const request = capture.parse(tokens);

	if (request === undefined) return;

	const result = v.safeParse(capture_indices, request);

	// An array or promise with no enumerable keys is not a bare save request.
	if (
		!result.success ||
		Object.prototype.toString.call(request) !== '[object Object]'
	)
		throw new Error('Invalid capture selection.');

	const { name_index, turn_index, argv_index } = result.output;
	const last = Math.max(name_index ?? -1, turn_index ?? -1);

	if (
		(argv_index === undefined
			? last !== tokens.length - 1
			: argv_index <= last || argv_index >= tokens.length) ||
		(name_index !== undefined && name_index === turn_index)
	)
		throw new Error('Invalid capture selection.');

	const options: ExtensionCaptureOptions = {};

	if (name_index !== undefined) options.name = tokens[name_index].raw;

	if (turn_index !== undefined) {
		const turn = tokens[turn_index].raw;

		if (!/^[1-9]\d*$/.test(turn))
			throw new Error('Invalid turn number.');
		options.turn = Number(turn);
	}

	if (argv_index !== undefined)
		options.argv = tokens.slice(argv_index).map(({ value }) => value);

	return options;
}

export function command_replay(
	capture: ExtensionSlashCommand['capture'],
	args: string,
	signal: AbortSignal,
	{ chat, services }: { chat: Conversation; services?: AppServices },
): NonNullable<ExtensionContext['replay']> {
	const request = capture_request(capture, args);

	return {
		turns() {
			signal.throwIfAborted();

			return eval_turns(chat.turns, chat.redact);
		},
		async save_requested_case() {
			signal.throwIfAborted();

			if (request)
				return save_requested_case(request, chat, services, signal);
		},
	};
}
