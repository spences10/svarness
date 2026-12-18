import {
	agent_post_kinds,
	agent_tools,
	coordinator,
	default_agent_limit,
	everyone,
	peer_text_limit,
	peer_tool_names,
} from '@svarness/domain';
import type {
	AgentWorkspace,
	ExtensionAgent,
	ExtensionAgentHost,
	ExtensionAgentProvider,
	ExtensionAgentSupport,
} from '@svarness/domain/extension-api';
import { Agent, agent_chat } from './agent.svelte.ts';
import {
	delivered_text,
	system,
	with_commands,
} from './mail-text.ts';
import {
	agent_options,
	type OpenedWorkspace,
	type TeamOptions,
} from './ports.ts';
import { QueuedMail } from './queued-mail.svelte.ts';

export function agent_support(): ExtensionAgentSupport {
	return {
		coordinator,
		everyone,
		system,
		delivered_text,
		with_commands,
		agent_tools: [...agent_tools],
		post_kinds: [...agent_post_kinds],
		peer_names: { ...peer_tool_names },
		peer_text_limit,
	};
}

export function create_team(
	provider: ExtensionAgentProvider,
	options: TeamOptions,
) {
	return provider.create(agent_host(provider.tool_names, options));
}

function child_host(
	excluded: readonly string[],
	options: TeamOptions,
	agent: Agent,
	parent: TeamOptions['parent'],
	place?: OpenedWorkspace,
) {
	const nested: ExtensionAgentHost = agent_host(excluded, {
		...options,
		parent,
		place,
		coordinator: agent_chat(agent),
		// A lead owns its conversation even when the root switches sessions.
		current: () => agent.accepts_messages,
		mail_history: undefined,
		on_turn_end: undefined,
		...options.children?.(agent.name, (name) =>
			nested.agents.find((child) => child.name === name),
		),
		// Never open or land a branch against another checkout. Only
		// local worktrees have a host directory to branch from again.
		...(place && {
			sandboxes: undefined,
			open_workspace: undefined,
			branches: undefined,
			...(place.root && options.checkout?.(place.root)),
		}),
	});

	return nested;
}

export function agent_host(
	excluded: readonly string[],
	options: TeamOptions,
): ExtensionAgentHost {
	let agents = $state.raw<ExtensionAgent[]>([]);
	const workspaces = new WeakMap<AgentWorkspace, OpenedWorkspace>();

	const { open_workspace, sandboxes } = options;

	function handle(workspace: OpenedWorkspace) {
		const place = {
			branch: workspace.branch,
			close: () => workspace.close(),
		};

		workspaces.set(place, workspace);

		return place;
	}

	return {
		get agents() {
			return agents;
		},
		coordinator: new QueuedMail(options.coordinator),
		mail_history: options.mail_history,
		models: options.models,
		current: options.current,
		branches: options.branches,
		branch_prompt: options.branch_prompt,
		ask_merge: options.ask_merge,
		on_turn_end: options.on_turn_end,
		limit() {
			const value = Math.floor(options.limit?.() ?? NaN);

			return value >= 1 ? value : default_agent_limit;
		},
		open_workspace:
			open_workspace && ((name) => open_workspace(name).then(handle)),
		sandboxes: sandboxes && {
			providers: () => sandboxes.providers(),
			text: () => sandboxes.text(),
			open: (id, name) => sandboxes.open(id, name).then(handle),
		},
		create(spec, tools, place, bind) {
			const workspace = place && workspaces.get(place);

			if (place && !workspace)
				throw new Error('Unknown agent workspace.');

			const effective = workspace ?? options.place;

			const setup = agent_options(
				options.parent,
				spec,
				options.model_for,
				effective?.ports,
			);

			const own = [...tools];

			const extra_tools = () => [
				...(setup.extra_tools?.() ?? []).filter(
					(tool) => !excluded.includes(tool.name),
				),
				...own,
			];

			const task = [spec.task.trim(), effective?.intro]
				.filter(Boolean)
				.join('\n\n');

			const sandbox =
				spec.workspace === 'worktree' || spec.workspace === 'here'
					? undefined
					: spec.workspace;

			const agent = new Agent(
				{ ...spec, task, sandbox },
				{ ...setup, extra_tools },
				workspace,
				workspace?.notes,
			);

			if (bind) {
				const binding = bind(
					child_host(excluded, options, agent, setup, effective),
				);

				own.push(...binding.tools);
				agent.bind_children(() => binding.dispose());
			}

			agents = [...agents, agent];

			return agent;
		},
	};
}
