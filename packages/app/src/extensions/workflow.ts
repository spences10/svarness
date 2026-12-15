import type { Conversation } from '@svarness/core';
import {
	workflow_advice_name,
	workflow_tool_name,
} from '@svarness/domain';
import type {
	ExtensionApi,
	ExtensionTool,
} from '@svarness/domain/extension-api';
import type { ModelAccess } from '@svarness/model';
import {
	model_history_text,
	type ObservabilityStore,
} from '@svarness/observability';
import {
	eval_request,
	workflow_tool,
} from '../commands/eval-advice.ts';
import {
	capture_turn,
	replay_turns,
} from '../commands/eval-command.ts';
import { workflow_trace } from '../commands/workflow-trace.ts';
import type { AdviceServices, AppServices } from '../services.ts';
import { command_info, workflow_commands } from './commands.ts';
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

// The conversation and its services are created after extensions start.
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

// The terminal supplies the same project reader and runner as its eval CLI.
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

	const advice: AdviceServices = {
		eval_advice: (name) => evals.project_advice(host.workspace, name),
	};

	return {
		tools: [
			workflow_tool(advice),
			evals.session_workflow(host, live.workflow.access),
		],
		bind_chat(chat: Conversation, log?: ObservabilityStore) {
			session.chat = chat;

			if (log)
				advice.model_history = () =>
					model_history_text(log.model_history(host.workspace));
		},
		bind_services(services: AppServices) {
			Object.assign(services, advice);
			session.trace = services.trace?.bind(services);
		},
	};
}

export function workflow_registration(
	service: ReturnType<typeof create_workflow>,
	current: () =>
		| { chat: Conversation; services?: AppServices }
		| undefined,
) {
	return (api: ExtensionApi) => {
		api.register_tool_source(
			[workflow_advice_name, workflow_tool_name],
			() => service?.tools ?? [],
		);
		api.register_command({
			...command_info(workflow_commands[0]),
			async run(args) {
				const session = current();

				if (!session) throw new Error('Evals are unavailable.');
				const { chat, services } = session;

				return (await eval_request(args, chat, services)).text;
			},
		});
	};
}
