import type {
	ChatModel,
	ConversationOptions,
	Mode,
	ReviewRules,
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
	'writer' | 'shell' | 'checker' | 'views'
> & {
	/** Read, list and codemode in the checkout, for the agent's model. */
	tools?: ReadTools;
	place?: SandboxPlace;
	/**
	 * The ports run in a sandbox, not on this machine: no change or
	 * command waits for review, whatever the edit mode.
	 */
	sandbox?: boolean;
};

const sandbox_rules =
	(parent: ConversationOptions) => (): ReviewRules => ({
		...(parent.rules?.() ?? { outside_writes: true }),
		sandbox: true,
	});

/**
 * The options of an agent's conversation: the parent's ports, narrowed
 * to the chosen tools. `parent_mode` is read at each change and command,
 * so the agent cannot loosen the edit mode, and its writer, shell and
 * rules are the parent's own, so neither can it loosen the guardrails.
 * In a sandbox the mode is auto and nothing is reviewed per action: the
 * sandbox is the boundary, and its work comes back as a branch.
 */
export function agent_options(
	parent: ConversationOptions,
	parent_mode: () => Mode,
	choices: AgentChoices & { name: string },
	model_for?: ModelFor,
	workspace?: WorkspacePorts,
): ConversationOptions {
	// The checkout moves the ports the parent has; it gives none it lacks.
	// A sandbox has no fallback: a port it lacks would run on this machine.
	const base = { ...parent };

	for (const key of ['writer', 'shell', 'checker', 'views'] as const)
		if (parent[key] && (workspace?.[key] || workspace?.sandbox))
			Object.assign(base, { [key]: workspace[key] });

	const unknown = (choices.tools ?? []).filter(
		(tool) => !agent_tools.includes(tool),
	);

	if (unknown.length)
		throw new Error(`Unknown agent tools: ${unknown.join(', ')}.`);
	const keep = new Set<AgentTool>(choices.tools ?? agent_tools);

	const chosen =
		choices.model !== undefined || choices.thinking !== undefined;

	if (chosen && !model_for)
		throw new Error(
			'This team cannot choose a model or thinking level.',
		);

	const mode = workspace?.sandbox
		? () => 'auto' as const
		: parent_mode;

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
		// In a sandbox nothing waits for review, whatever the parent's mode.
		mode: mode(),
		mode_source: mode,
		writer: keep.has('write') ? base.writer : undefined,
		checker: keep.has('write') ? base.checker : undefined,
		shell: keep.has('shell') ? base.shell : undefined,
		views: keep.has('views') ? base.views : undefined,
		recall: keep.has('recall') ? parent.recall : undefined,
		// The sandbox is the boundary; its work is reviewed as a branch.
		...(workspace?.sandbox && { rules: sandbox_rules(parent) }),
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
