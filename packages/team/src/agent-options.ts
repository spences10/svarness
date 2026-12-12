import type {
	ChatModel,
	ConversationOptions,
	WorkspaceTools,
} from '@svarness/core';

/** What an agent can be given of the parent's ports. */
export const agent_tools = [
	'write',
	'shell',
	'views',
	'recall',
	'extensions',
] as const;

export type AgentTool = (typeof agent_tools)[number];

/** What the coordinator chooses for one agent. Unset: the parent's. */
export type AgentChoices = {
	/** A model the user has signed in to, by the id the app knows it by. */
	model?: string;
	/** A thinking level, by name (docs/thinking.md). */
	thinking?: string;
	/** The parent's tools the agent keeps. It cannot gain any. */
	tools?: readonly AgentTool[];
};

/**
 * The model of one agent, from its name and the model and thinking level
 * chosen for it (unset: the parent's). Called for every agent, so the app
 * can give each its own model object.
 */
export type ModelFor = (agent: {
	name: string;
	model?: string;
	thinking?: string;
	/** The read tools of its own checkout or sandbox. Absent: the parent's. */
	tools?: ReadTools;
	/** Set for a sandbox: where the repository is here and in the sandbox. */
	place?: SandboxPlace;
}) => ChatModel;

/** Where the repository is on this machine and in a sandbox. */
export type SandboxPlace = {
	repo: string;
	root: string;
	/** The user's files that arrived in it, by their paths under the root. */
	copied?: ReadonlySet<string>;
};

/** The tools a model reads the workspace with. */
export type ReadTools = Pick<
	WorkspaceTools,
	'read' | 'list' | 'codemode'
>;

/** The ports an agent's own checkout replaces; the rest stay the parent's. */
export type WorkspacePorts = Pick<
	ConversationOptions,
	'writer' | 'shell' | 'checker' | 'report' | 'views'
> & {
	/** Read, list and codemode in the checkout, for the agent's model. */
	tools?: ReadTools;
	place?: SandboxPlace;
	/**
	 * The ports run in a sandbox, not on this machine: a port the
	 * sandbox lacks is left out, not taken from the parent.
	 */
	sandbox?: boolean;
};

/**
 * The options of an agent's conversation: the parent's ports, narrowed
 * to the chosen tools, with those of its own checkout or sandbox in
 * place of the parent's.
 */
export function agent_options(
	parent: ConversationOptions,
	choices: AgentChoices & { name: string },
	model_for?: ModelFor,
	workspace?: WorkspacePorts,
): ConversationOptions {
	// The checkout moves the ports the parent has; it gives none it lacks.
	// A sandbox has no fallback: a port it lacks would run on this machine.
	const base = { ...parent };

	for (const key of ['writer', 'shell', 'views'] as const)
		if (parent[key] && (workspace?.[key] || workspace?.sandbox))
			Object.assign(base, { [key]: workspace[key] });

	const unknown = (choices.tools ?? []).filter(
		(tool) => !agent_tools.includes(tool),
	);

	if (unknown.length)
		throw new Error(`Unknown agent tools: ${unknown.join(', ')}.`);
	const keep = new Set<AgentTool>(choices.tools ?? agent_tools);

	// Turn-end checks resolve changed paths in their own checkout. Never
	// fall back to the parent's copy of a worktree or sandbox file.
	const checks = keep.has('write')
		? (workspace ?? parent)
		: undefined;

	const chosen =
		choices.model !== undefined || choices.thinking !== undefined;

	if (chosen && !model_for)
		throw new Error(
			'This team cannot choose a model or thinking level.',
		);

	return {
		...base,
		model: model_for
			? model_for({
					name: choices.name,
					model: choices.model,
					thinking: choices.thinking,
					tools: workspace?.tools,
					place: workspace?.sandbox ? workspace.place : undefined,
				})
			: parent.model,
		writer: keep.has('write') ? base.writer : undefined,
		checker: parent.checker && checks?.checker,
		report: parent.report && checks?.report,
		shell: keep.has('shell') ? base.shell : undefined,
		views: keep.has('views') ? base.views : undefined,
		recall: keep.has('recall') ? parent.recall : undefined,
		// Extension tools such as LSP read the parent's checkout, and there
		// is no way yet to root them in another, so a worktree or sandbox
		// agent has none.
		extra_tools:
			keep.has('extensions') && !workspace
				? parent.extra_tools
				: () => [],
		// Widgets belong to the user's screen, not to an agent.
		sources: [],
	};
}
