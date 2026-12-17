import type { Conversation } from '@svarness/core';
import type {
	ExtensionContext,
	ExtensionReplay,
	ExtensionTool,
} from '@svarness/domain/extension-api';
import { case_name_pattern } from '@svarness/eval-case';
import type { ModelAccess } from '@svarness/model';
import { model_history_text } from '@svarness/observability';
import {
	capture_turn,
	eval_turns,
	save_requested_case,
	replay_turns,
} from '../commands/eval-capture.ts';
import { workflow_trace } from '../commands/workflow-trace.ts';
import type { AppServices } from '../services.ts';
import type { LiveContext } from './types.ts';

async function available_models(access: ModelAccess, query: string) {
	const terms = query.toLowerCase().split(/\s+/);
	const configured = await access.configured();

	const matches = configured.flatMap(({ provider }) =>
		access
			.models(provider)
			.filter((model) => {
				const text =
					`${provider}/${model.id} ${model.name}`.toLowerCase();

				return terms.every((t) => text.includes(t));
			})
			.map((model) => `${model.name}: ${provider}/${model.id}`),
	);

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
		async capture(options: Parameters<typeof capture_turn>[2]) {
			if (!session.chat?.can_write)
				throw new Error('Cannot capture changes in this session.');

			return capture_turn(session.chat, cwd, options);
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
		): ExtensionTool;
	},
	live: LiveContext,
) {
	if (!live.workflow) return;
	const session = live.workflow;
	const host = workflow_host(live, session);
	const tool = evals.session_workflow(host, session.access);
	const { name, description, parameters } = tool;

	const replay: ExtensionReplay = {
		tool: {
			name,
			description,
			parameters: structuredClone(parameters),
			inherit: false,
		},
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
	};

	return { replay, run: tool.run.bind(tool) };
}

export function command_replay(
	name: string,
	args: string,
	signal: AbortSignal,
	{ chat, services }: { chat: Conversation; services?: AppServices },
): NonNullable<ExtensionContext['replay']> {
	return {
		turns() {
			signal.throwIfAborted();

			return eval_turns(chat.turns, chat.redact);
		},
		async save_requested_case() {
			signal.throwIfAborted();

			if (name === 'eval')
				return save_requested_case(args, chat, services);
		},
	};
}
