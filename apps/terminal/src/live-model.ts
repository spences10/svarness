import type { AgentRecording } from '@svarness/app/agent/sessions';
import type { LiveLaunch } from '@svarness/app/args';
import { agent_sandboxes, context_at } from '@svarness/app/box-agent';
import { capabilities_summary } from '@svarness/app/commands/commands';
import type { LiveContext } from '@svarness/app/extensions/types';
import type { bind_session_services } from '@svarness/app/session-services.svelte';
import { image_policy } from '@svarness/app/settings/image-fields';
import { sandbox_settings } from '@svarness/app/settings/sandbox-fields';
import type { Settings } from '@svarness/app/settings/settings.svelte';
import { caching_of } from '@svarness/app/settings/turn-settings';
import { ProjectTrust } from '@svarness/app/trust';
import { Questions } from '@svarness/app/questions';
import {
	Conversation,
	type ConversationOptions,
} from '@svarness/core';
import type { WorkspaceTools } from '@svarness/domain';
import type { ModelAccess, Selection } from '@svarness/model';
import { observe_model } from '@svarness/observability';
import type {
	ReadTools,
	SandboxPlace,
} from '@svarness/app/agent/ports';
import {
	session_commands,
	start_extensions,
} from './extensions/index.ts';

type LaunchFlags = Pick<
	LiveLaunch,
	'approve' | 'extensions' | 'model' | 'print'
>;

function start_session(
	live: typeof import('@svarness/model'),
	cwd: string,
	settings: Settings,
	access: ModelAccess,
	session: AgentRecording['session'],
	flags?: LaunchFlags,
) {
	const questions = new Questions();

	const trust = new ProjectTrust({
		cwd,
		questions,
		override: flags?.approve,
		store: live.open_trust_store(access.auth_path),
		setting: () => settings.project_trust,
	});

	const workflow: NonNullable<LiveContext['workflow']> = {
		access,
		settings,
	};

	const extensions = start_extensions({
		auth_path: access.auth_path,
		cwd,
		session,
		questions,
		trust,
		extensions: settings.extensions,
		extension_files: flags?.extensions,
		workflow,
		sandbox: () => sandbox_settings(settings),
		interactive: !flags?.print,
		sandbox_prompt: () =>
			!flags?.print && settings.sandbox_prompt === 'on',
		add_themes: (registered) => settings.add_themes(registered),
	});

	settings.sandbox = () => extensions.user.found.sandbox;
	settings.agents = () => !!extensions.team;

	const agent = live.create_agent_source(
		cwd,
		() => settings.project_context === 'on',
		undefined,
		() => extensions.user.info(),
	);

	return { extensions, questions, trust, agent, workflow };
}

export function open_live_model(
	live: typeof import('@svarness/model'),
	cwd: string,
	tools: WorkspaceTools,
	settings: Settings,
	access: ModelAccess,
	flags?: LaunchFlags,
) {
	let current: AgentRecording['session'] = () => undefined;
	const session = () => current();

	const { extensions, questions, trust, agent, workflow } =
		start_session(live, cwd, settings, access, session, flags);

	const registry = extensions.user;

	const open = (
		selection: () => Selection,
		suggesting: () => boolean,
		own: ReadTools = tools,
		cache_key = session,
		place?: SandboxPlace,
	) =>
		live.create_live_model(
			{ ...own, images: () => image_policy(settings) },
			selection,
			Promise.resolve(access),
			() => capabilities_summary(session_commands(extensions)),
			place ? context_at(agent.context, place) : agent.context,
			{
				env_override: !flags?.model,
				suggesting,
				caching: () => caching_of(settings.prompt_cache, cache_key()),
				requests: settings.requests,
				context_window: settings.windows.for_model,
			},
		);

	return {
		model: open(
			() => settings.session_model.value,
			() => !flags?.print && settings.suggest === 'on',
		),
		agent,
		extensions,
		trust,
		get team() {
			return extensions.team;
		},
		workflow,
		bind(
			chat: Conversation,
			parent: ConversationOptions,
			record: AgentRecording,
		) {
			current = record.session;
			registry.command_host = {
				session,
				access,
				chat,
				settings,
				get team() {
					return extensions.team;
				},
				get workflows() {
					return registry.found.workflows;
				},
				tools: (name) => registry.found.read_tools(name),
				hooks: parent.hooks,
				run_call: live.run_call,
			};

			workflow.chat = chat;
			workflow.log = record.stores.observability;
			registry.found.on_team((team) =>
				team.start(record, {
					open,
					settings,
					access,
					questions,
					parent,
					coordinator: chat,
					sandboxes: agent_sandboxes(
						() => registry.found.sandbox?.workspaces,
						settings,
						agent.context,
					),
				}),
			);
		},
	};
}

export function bind_live_services(
	{
		services,
		on_saved,
		session_start,
	}: ReturnType<typeof bind_session_services>,
	opened: ReturnType<typeof open_live_model>,
) {
	const registry = opened.extensions.user;
	registry.found.session = session_start;
	registry.session_signal = () =>
		services.session_signal?.() ?? registry.found.signal;

	registry.found.on_team((team) => {
		team.attach(services);
		on_saved(() => team.saves?.saved_coordinator());
	});

	services.agent_info = opened.agent.info;
	services.trust = opened.trust;
	opened.workflow.trace = services.trace?.bind(services);

	const usage = services.usage.bind(services);

	if (registry.command_host)
		registry.command_host.usage = () => usage('session').totals;

	services.usage = (scope) => {
		const summary = usage(scope);

		const sandbox = registry.found.sandbox;

		if (!sandbox || !summary.agents) return summary;

		return {
			...summary,
			agents: summary.agents.map((agent) => {
				const sandbox_ms = sandbox.time_of(agent.name);

				return sandbox_ms === undefined
					? agent
					: { ...agent, sandbox_ms };
			}),
		};
	};
}

export function open_conversation(
	opened: ReturnType<typeof open_live_model> | undefined,
	options: ConversationOptions,
	record: AgentRecording,
) {
	const parent = {
		...options,
		model: observe_model(options.model, record.stores, {
			workspace: record.workspace,
			session: record.session,
			messages: () => chat.messages,
		}),
	};

	const chat: Conversation = new Conversation(parent);
	opened?.bind(chat, parent, record);

	return chat;
}
