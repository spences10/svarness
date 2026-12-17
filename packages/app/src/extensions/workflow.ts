import type { Conversation } from '@svarness/core';
import {
	workflow_advice_name,
	workflow_tool_name,
} from '@svarness/domain';
import type {
	ExtensionApi,
	ExtensionTool,
	ExtensionWorkflowAdvice,
	ExtensionWorkflowProvider,
} from '@svarness/domain/extension-api';
import { case_name_pattern } from '@svarness/eval-case';
import type { ModelAccess } from '@svarness/model';
import {
	model_history_text,
	type ObservabilityStore,
} from '@svarness/observability';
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

type WorkflowSession = {
	chat?: Conversation;
	trace?: AppServices['trace'];
};

function workflow_host(
	{ cwd, trust }: LiveContext,
	{ access, settings }: NonNullable<LiveContext['workflow']>,
	session: WorkflowSession,
) {
	return {
		workspace: cwd,
		current() {
			const { provider, model } =
				settings.model_override ?? settings.session_model.value;

			return provider && model ? `${provider}/${model}` : undefined;
		},
		models: (query: string) => available_models(access, query),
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
	const session: WorkflowSession = {};
	const host = workflow_host(live, live.workflow, session);

	const advice: ExtensionWorkflowAdvice = {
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

	return {
		advice,
		replay: evals.session_workflow(host, live.workflow.access),
		bind_chat(chat: Conversation, log?: ObservabilityStore) {
			session.chat = chat;

			if (log)
				advice.model_history = () =>
					host.redact(
						model_history_text(log.model_history(host.workspace)),
					);
		},
		bind_services(services: AppServices) {
			Object.assign(services, advice);
			session.trace = services.trace?.bind(services);
		},
	};
}

function workflow_sources(advice?: ExtensionWorkflowAdvice) {
	return {
		case_name_pattern: case_name_pattern.source,
		eval_advice: advice?.eval_advice?.bind(advice),
		get model_history() {
			return advice?.model_history?.bind(advice);
		},
	};
}

export function workflow_registration(
	api: Pick<
		ExtensionApi,
		'register_command' | 'register_tool_source'
	>,
	provider: ExtensionWorkflowProvider,
	service: ReturnType<typeof create_workflow>,
	current?: () =>
		| { chat: Conversation; services?: AppServices }
		| undefined,
) {
	const tools = service && [
		{
			...provider.advice(workflow_sources(service.advice)),
			name: workflow_advice_name,
		},
		service.replay,
	];

	api.register_tool_source(
		[workflow_advice_name, workflow_tool_name],
		() => tools ?? [],
	);
	api.register_command({
		name: 'eval',
		description: provider.description,
		changes: true,
		takes_args: true,
		async run(args, { signal }) {
			const session = current?.();

			if (!session) throw new Error('Evals are unavailable.');
			const { chat, services } = session;
			signal.throwIfAborted();
			const saved = await save_requested_case(args, chat, services);

			if (saved !== undefined) return saved;
			signal.throwIfAborted();

			return provider.command(args, {
				...workflow_sources(services),
				turns: () => {
					signal.throwIfAborted();

					return eval_turns(chat.turns, chat.redact);
				},
			});
		},
	});

	return tools && { tools };
}
