import type { ConversationOptions } from '@svarness/core';
import type { ChatModel, WorkspaceTools } from '@svarness/domain';
import type { SandboxPlace } from '@svarness/domain/extension-sandbox';

export type { SandboxPlace } from '@svarness/domain/extension-sandbox';

export const agent_tools = [
	'write',
	'shell',
	'views',
	'recall',
	'extensions',
] as const;

export type AgentTool = (typeof agent_tools)[number];

export type AgentChoices = {
	model?: string;
	thinking?: string;
	tools?: readonly AgentTool[];
};

export type ModelFor = (agent: {
	name: string;
	model?: string;
	thinking?: string;
	tools?: ReadTools;
	place?: SandboxPlace;
}) => ChatModel;

export type ReadTools = Pick<
	WorkspaceTools,
	'read' | 'list' | 'codemode'
>;

export type WorkspacePorts = Pick<
	ConversationOptions,
	'writer' | 'shell' | 'views'
> & {
	tools?: ReadTools;
	place?: SandboxPlace;
	sandbox?: boolean;
};

export function agent_options(
	parent: ConversationOptions,
	choices: AgentChoices & { name: string },
	model_for?: ModelFor,
	workspace?: WorkspacePorts,
): ConversationOptions {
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
		shell: keep.has('shell') ? base.shell : undefined,
		views: keep.has('views') ? base.views : undefined,
		recall: keep.has('recall') ? parent.recall : undefined,
		extra_tools:
			keep.has('extensions') && !workspace
				? parent.extra_tools
				: () => [],
		sources: [],
	};
}
