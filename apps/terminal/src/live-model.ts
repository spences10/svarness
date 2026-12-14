import {
	create_agent_sessions,
	type AgentRecording,
} from '@svarness/app/agent/sessions';
import { team_models } from '@svarness/app/agent/team-models';
import { context_at } from '@svarness/app/box-agent';
import { capabilities_summary } from '@svarness/app/commands/commands';
import {
	capture_turn,
	replay_turns,
} from '@svarness/app/commands/eval-command';
import { workflow_trace } from '@svarness/app/commands/workflow-trace';
import { command_options } from '@svarness/app/local-ports';
import { merge_asker } from '@svarness/app/merge-question';
import type {
	AdviceServices,
	AppServices,
} from '@svarness/app/services';
import { image_policy } from '@svarness/app/settings/image-fields';
import { sandbox_settings } from '@svarness/app/settings/sandbox-fields';
import type { Settings } from '@svarness/app/settings/settings.svelte';
import { caching_of } from '@svarness/app/settings/turn-settings';
import { ProjectTrust } from '@svarness/app/trust';
import { Questions } from '@svarness/ask-user';
import {
	Conversation,
	type ConversationOptions,
} from '@svarness/core';
import type { WorkspaceTools } from '@svarness/domain';
import {
	project_advice,
	session_workflow,
} from '@svarness/eval/command';
import {
	create_branch_lander,
	create_worktree_opener,
} from '@svarness/local';
import type {
	ExtensionsInfo,
	ModelAccess,
	Selection,
} from '@svarness/model';
import {
	model_history_text,
	observe_model,
} from '@svarness/observability';
import type { ReadTools, SandboxPlace } from '@svarness/team';
import {
	bind_team,
	mcp_servers_of,
	sandbox_setup_of,
	start_extensions,
	team_of,
	user_extensions_of,
} from './extensions/index.ts';

// Where open_conversation puts what saves the agents as sessions, and
// the coordinator's session id, which its requests are cached under.
type AgentSessionsSlot = {
	saves?: ReturnType<typeof create_agent_sessions>;
	session?: () => string | undefined;
};

type WorkflowSession = {
	chat?: Conversation;
	trace?: AppServices['trace'];
};

// What the extensions read of the settings (F2), at each use.
const extension_settings = (settings: Settings) => ({
	sandbox: () => sandbox_settings(settings),
	sandbox_prompt: () => settings.sandbox_prompt === 'on',
	ask_user: () => settings.ask_user === 'on',
});

// The folder's trust and the extensions that start with the session. The
// app's questions (project trust, merging an agent's branch) and the
// model's (ask_user) share one channel, so only one waits at a time.
function start_session(
	live: typeof import('@svarness/model'),
	session: {
		cwd: string;
		access: ModelAccess;
		settings: Settings;
		id: () => string | undefined;
		flags?: { approve?: boolean; extensions?: readonly string[] };
	},
) {
	const { cwd, access, settings, flags } = session;
	const questions = new Questions();

	const trust = new ProjectTrust({
		cwd,
		store: live.open_trust_store(access.auth_path),
		questions,
		override: flags?.approve,
		setting: () => settings.project_trust,
	});

	const advice: AdviceServices = {
		eval_advice: (name) => project_advice(cwd, name),
	};

	const context: WorkflowSession = {};

	const experiment = session_workflow(
		{
			workspace: cwd,
			current: () => {
				const { provider, model } =
					settings.model_override ?? settings.session_model.value;

				return provider && model ? `${provider}/${model}` : undefined;
			},
			models: (query) => available_models(access, query),
			inspect(turn) {
				const trace = context.trace?.();

				return [
					trace && workflow_trace(trace, turn),
					context.chat && replay_turns(context.chat),
				]
					.filter(Boolean)
					.join('\n');
			},
			async capture(options) {
				if (!context.chat?.can_write)
					throw new Error('Cannot capture changes in this session.');

				return capture_turn(context.chat, cwd, options);
			},
			async allow(signal) {
				if (!context.chat?.can_run) return false;

				return trust.allow(
					'Replay setup and checks run commands as you.',
					signal,
				);
			},
			redact: (text) => context.chat?.redact?.(text) ?? text,
		},
		access,
	);

	// Extensions' keys sit beside the model's.
	const extensions = start_extensions({
		auth_path: access.auth_path,
		cwd,
		advice,
		experiment,
		session: session.id,
		questions,
		...extension_settings(settings),
		add_themes: (registered) => settings.add_themes(registered),
		trust,
		extension_files: flags?.extensions,
	});

	return { trust, extensions, questions, advice, context };
}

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

// The model for a live session, and the source of its context files and
// skills, which are read afresh at each reply and command.
export function open_live_model(
	live: typeof import('@svarness/model'),
	cwd: string,
	tools: WorkspaceTools,
	settings: Settings,
	access: ModelAccess,
	// Command-line choices: --approve or --no-approve trusts the folder,
	// or not, for this run; -e names extension files to load.
	flags?: { approve?: boolean; extensions?: readonly string[] },
) {
	// Set once the session's extensions have started, below.
	let user_extensions: () => ExtensionsInfo | undefined = () =>
		undefined;

	const agent = live.create_agent_source(
		cwd,
		() => settings.project_context === 'on',
		undefined,
		() => user_extensions(),
	);

	const agent_sessions: AgentSessionsSlot = {};

	// A model with this session's tools and context, for the given choice.
	// An agent's own checkout or sandbox gives its read tools, and a
	// sandbox's `place` its paths.
	const open = (
		selection: () => Selection,
		suggesting: () => boolean,
		own: ReadTools = tools,
		// The session the requests are cached under: this one, or an agent's.
		cache_key: () => string | undefined = () =>
			agent_sessions.session?.(),
		place?: SandboxPlace,
	) =>
		live.create_live_model(
			{ ...own, images: () => image_policy(settings) },
			selection,
			Promise.resolve(access),
			capabilities_summary(),
			place ? context_at(agent.context, place) : agent.context,
			{
				suggesting,
				caching: () => caching_of(settings.prompt_cache, cache_key()),
				requests: settings.requests,
				context_window: settings.windows.for_model,
			},
		);

	const model = open(
		() => settings.session_model.value,
		// Read at each ask, so turning it off stops the next request.
		() => settings.suggest === 'on',
	);

	const { trust, extensions, questions, advice, context } =
		start_session(live, {
			cwd,
			access,
			settings,
			flags,
			id: () => agent_sessions.session?.(),
		});

	user_extensions = () => user_extensions_of(extensions);

	// The Sandbox panel (F2) shows its image probes.
	settings.sandbox = sandbox_setup_of(extensions);
	settings.mcp = mcp_servers_of(extensions);

	const ports = command_options(settings);

	return {
		model,
		advice,
		context,
		agent,
		extensions,
		trust,
		// Set by open_conversation: what saves the agents as sessions.
		agent_sessions,
		// What the agents of this session's team are built with.
		team: {
			...team_models(open, settings, access),
			limit: () => Number(settings.agent_limit),
			open_workspace: create_worktree_opener(cwd, ports),
			sandboxes: sandbox_setup_of(extensions)?.places(agent.context),
			// How the branch a worktree or sandbox agent leaves lands.
			branches: create_branch_lander(cwd),
			branch_prompt: () => settings.branch_prompt === 'on',
			ask_merge: merge_asker(questions),
		},
	};
}

// Adds to the session's own services what only a live session has: its
// context files and skills, and each agent's sandbox time in /usage.
export function bind_live_services(
	{
		services,
		on_saved,
	}: { services: AppServices; on_saved: (hook: () => void) => void },
	opened: ReturnType<typeof open_live_model>,
) {
	// An agent waits for its coordinator's session to be saved.
	on_saved(() => opened.agent_sessions.saves?.saved_coordinator());
	services.agent_info = opened.agent.info;
	services.trust = opened.trust;
	Object.assign(services, opened.advice);
	opened.context.trace = services.trace?.bind(services);
	const usage = services.usage.bind(services);

	services.usage = (scope) => {
		const summary = usage(scope);
		const sandbox = sandbox_setup_of(opened.extensions);

		return {
			...summary,
			...(summary.agents && {
				agents: summary.agents.map((agent) => {
					const sandbox_ms = sandbox?.time_of(agent.name);

					return sandbox_ms === undefined
						? agent
						: { ...agent, sandbox_ms };
				}),
			}),
		};
	};
}

// The coordinator's conversation. In a live session the agent tools get
// a team whose agents are built from the same options, each with its
// own model and its own session (docs/sessions.md), and whose results
// and questions wake this conversation. Requests and tool calls of the
// coordinator and of each agent go to the observability log.
export function open_conversation(
	opened: ReturnType<typeof open_live_model> | undefined,
	options: ConversationOptions,
	record: AgentRecording,
) {
	if (opened) opened.agent_sessions.session = record.session;

	const parent = {
		...options,
		model: observe_model(options.model, record.stores, {
			workspace: record.workspace,
			session: record.session,
			messages: () => chat.messages,
		}),
	};

	const chat: Conversation = new Conversation(parent);

	if (opened) {
		opened.context.chat = chat;
		const log = record.stores.observability;

		if (log)
			opened.advice.model_history = () =>
				model_history_text(log.model_history(record.workspace));

		const agents = create_agent_sessions(record, (name) =>
			team_of(opened.extensions)?.agent(name),
		);

		opened.agent_sessions.saves = agents;
		bind_team(
			opened.extensions,
			{
				parent,
				coordinator: chat,
				model_for: agents.model_for(opened.team.model_for),
				limit: opened.team.limit,
				open_workspace: opened.team.open_workspace,
				branches: opened.team.branches,
				branch_prompt: opened.team.branch_prompt,
				ask_merge: opened.team.ask_merge,
				sandboxes: opened.team.sandboxes,
				on_turn_end: (agent) => agents.turn_ended(agent.name),
			},
			opened.team.describe,
		);

		// Clean-up skips the sandboxes of this session's agents.
		const setup = sandbox_setup_of(opened.extensions);

		if (setup)
			setup.live = () =>
				team_of(opened.extensions)?.live_sandboxes() ?? new Set();
	}

	return chat;
}
