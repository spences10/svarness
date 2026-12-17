import {
	agent_post_kinds,
	agent_tools,
	coordinator,
	default_agent_limit,
	everyone,
	peer_text_limit,
	peer_tool_names,
	workflow_tool_name,
} from '@svarness/domain';
import type {
	AgentWorkspace,
	ExtensionAgent,
	ExtensionAgentHost,
	ExtensionAgentProvider,
	ExtensionAgentSupport,
} from '@svarness/domain/extension-api';
import {
	delivered_text,
	system,
	with_commands,
} from './mail-text.ts';
import { QueuedMail } from './queued-mail.svelte.ts';
import { Agent } from './agent.svelte.ts';
import {
	agent_options,
	type OpenedWorkspace,
	type TeamOptions,
} from './ports.ts';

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
	let agents = $state.raw<ExtensionAgent[]>([]);
	const workspaces = new WeakMap<AgentWorkspace, OpenedWorkspace>();

	const excluded: ReadonlySet<string> = new Set([
		...provider.tool_names,
		workflow_tool_name,
	]);

	const { open_workspace, sandboxes } = options;

	function handle(workspace: OpenedWorkspace) {
		const place = {
			branch: workspace.branch,
			close: () => workspace.close(),
		};

		workspaces.set(place, workspace);

		return place;
	}

	const host: ExtensionAgentHost = {
		get agents() {
			return agents;
		},
		coordinator: new QueuedMail(options.coordinator),
		mail_history: options.mail_history,
		current: options.current,
		branches: options.branches,
		branch_prompt: options.branch_prompt,
		ask_merge: options.ask_merge,
		failure_wait_ms: options.failure_wait_ms,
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
		create(spec, tools, place) {
			const workspace = place && workspaces.get(place);

			if (place && !workspace)
				throw new Error('Unknown agent workspace.');

			const setup = agent_options(
				options.parent,
				spec,
				options.model_for,
				workspace?.ports,
			);

			const inherited = setup.extra_tools;
			setup.extra_tools = () => [
				...(inherited?.() ?? []).filter(
					(tool) => !excluded.has(tool.name),
				),
				...tools,
			];

			const task = [spec.task.trim(), workspace?.intro]
				.filter(Boolean)
				.join('\n\n');

			const sandbox =
				spec.workspace === 'worktree' || spec.workspace === 'here'
					? undefined
					: spec.workspace;

			const agent = new Agent(
				{ ...spec, task, sandbox },
				setup,
				workspace,
				workspace?.notes,
			);

			agents = [...agents, agent];

			return agent;
		},
	};

	return provider.create(host);
}
