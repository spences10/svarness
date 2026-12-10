import { Questions } from '@svarness/ask-user';
import {
	Conversation,
	masked_in,
	type ConversationOptions,
	type WorkspaceTools,
} from '@svarness/core';
import {
	create_branch_lander,
	create_secret_mask,
	create_worktree_opener,
} from '@svarness/local';
import { stored_mcp_tokens } from '@svarness/mcp';
import type { ModelAccess, Selection } from '@svarness/model';
import { observe_model } from '@svarness/observability';
import { stored_sandbox_keys } from '@svarness/sandbox';
import { talk_keys } from '@svarness/talk';
import type { ReadTools, SandboxPlace } from '@svarness/team';
import {
	create_agent_sessions,
	type AgentRecording,
} from './agent-sessions.ts';
import { prompt_for } from './box-agent.ts';
import {
	bind_team,
	mcp_servers_of,
	sandbox_setup_of,
	start_extensions,
	team_of,
} from './extensions/index.ts';
import { image_policy } from './image-fields.ts';
import { command_options } from './local-ports.ts';
import { sandbox_settings } from './sandbox-fields.ts';
import type { AppServices } from './services.ts';
import type { Settings } from './settings.svelte.ts';
import { team_models } from './team-models.ts';
import { ProjectTrust } from './trust.ts';
import { caching_of, selection_of } from './turn-settings.ts';

// The keys stored for models, talk, sandboxes and MCP sign-ins, read
// afresh at each use.
export const known_secrets = (
	live: typeof import('@svarness/model'),
	access: Pick<ModelAccess, 'auth_path'>,
) => [
	...live.stored_secrets(access.auth_path),
	...talk_keys(access.auth_path),
	...stored_sandbox_keys(access.auth_path),
	...stored_mcp_tokens(access.auth_path),
];

// Where open_conversation puts what saves the agents as sessions, and
// the coordinator's session id, which its requests are cached under.
type AgentSessionsSlot = {
	saves?: ReturnType<typeof create_agent_sessions>;
	session?: () => string | undefined;
};

// Tool output is masked while the setting is on, including the keys
// stored for models and talk, read afresh at each tool result.
const secret_mask = (
	live: typeof import('@svarness/model'),
	settings: Settings,
	access: ModelAccess,
) =>
	create_secret_mask({
		enabled: () => settings.mask_secrets === 'on',
		known: () => known_secrets(live, access),
	});

// What the extensions read of the settings (F2), at each use.
const extension_settings = (settings: Settings) => ({
	sandbox: () => sandbox_settings(settings),
	sandbox_prompt: () => settings.sandbox_prompt === 'on',
	ask_user: () => settings.ask_user === 'on',
});

// The folder's trust and the extensions that start with the session. The
// app's questions (project trust) and the model's (ask_user) share one
// channel, so only one waits at a time on both screens.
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

	// Extensions' keys sit beside the model's.
	const extensions = start_extensions({
		auth_path: access.auth_path,
		cwd,
		session: session.id,
		questions,
		...extension_settings(settings),
		trust,
		extension_files: flags?.extensions,
	});

	return { trust, extensions, questions };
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
	const agent = live.create_agent_source(
		cwd,
		() => settings.project_context === 'on',
	);

	const mask = secret_mask(live, settings, access);

	const agent_sessions: AgentSessionsSlot = {};

	// A model with this session's tools and context, for the given choice.
	// An agent's own checkout or sandbox gives its read tools, and a
	// sandbox's `place` its paths; the mask stays this session's.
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
			{
				...own,
				mask,
				images: () => image_policy(settings),
			},
			selection,
			Promise.resolve(access),
			...prompt_for(place, agent.context, cwd),
			{
				suggesting,
				caching: () => caching_of(settings.prompt_cache, cache_key()),
				requests: settings.requests,
			},
		);

	const model = open(
		() => selection_of(settings),
		// Read at each ask, so turning it off stops the next request.
		() => settings.suggest === 'on',
	);

	const { trust, extensions } = start_session(live, {
		cwd,
		access,
		settings,
		flags,
		id: () => agent_sessions.session?.(),
	});

	// The Sandbox panel (F2) shows its image probes.
	settings.sandbox = sandbox_setup_of(extensions);
	settings.mcp = mcp_servers_of(extensions);

	const ports = command_options(settings);

	return {
		model,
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
			sandboxes: sandbox_setup_of(extensions)?.places(
				ports,
				agent.context,
			),
			// Where the user reviews what a worktree or sandbox agent leaves.
			branches: create_branch_lander(cwd),
			branch_prompt: () => settings.branch_prompt === 'on',
		},
	};
}

// Adds to the session's own services what only a live session has: its
// context files and skills, the size of what the last request sent, and
// how many secrets were masked in tool output this session.
// The browser twin reads the same object, so it sees them too.
export function bind_live_services(
	{
		services,
		on_saved,
	}: { services: AppServices; on_saved: (hook: () => void) => void },
	opened: ReturnType<typeof open_live_model>,
	chat: Pick<Conversation, 'messages'>,
) {
	// An agent waits for its coordinator's session to be saved.
	on_saved(() => opened.agent_sessions.saves?.saved_coordinator());
	services.agent_info = opened.agent.info;
	services.trust = opened.trust;
	services.context_breakdown = () =>
		opened.model.breakdown?.(chat.messages);
	const usage = services.usage.bind(services);

	services.usage = (scope) => {
		const summary = usage(scope);
		const masked = scope === 'session' ? masked_in(chat.messages) : 0;
		const sandbox = sandbox_setup_of(opened.extensions);

		return {
			...summary,
			...(masked && { masked }),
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
		const agents = create_agent_sessions(record, (name) =>
			team_of(opened.extensions)?.agent(name),
		);

		opened.agent_sessions.saves = agents;
		bind_team(
			opened.extensions,
			{
				parent,
				mode: () => chat.mode,
				coordinator: chat,
				model_for: agents.model_for(opened.team.model_for),
				limit: opened.team.limit,
				open_workspace: opened.team.open_workspace,
				branches: opened.team.branches,
				branch_prompt: opened.team.branch_prompt,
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
