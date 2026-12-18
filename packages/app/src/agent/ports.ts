import type { ConversationOptions } from '@svarness/core';
import type { ChatModel, WorkspaceTools } from '@svarness/domain';
import type { SandboxPlace } from '@svarness/domain/extension-sandbox';

export type { SandboxPlace } from '@svarness/domain/extension-sandbox';

import { agent_tools } from '@svarness/domain';
import type {
	AgentChoices,
	AgentTool,
	AgentWorkspace,
	ExtensionAgent,
	ExtensionAgentHost,
} from '@svarness/domain/extension-api';
import type { MailPort } from './queued-mail.svelte.ts';

export type OpenedWorkspace = AgentWorkspace & {
	root?: string;
	ports: WorkspacePorts;
	notes?: readonly string[];
	intro?: string;
};

export type SandboxPlaces = {
	providers(): readonly string[];
	text(): string;
	open(provider: string, name: string): Promise<OpenedWorkspace>;
};

export type TeamOptions = Pick<
	ExtensionAgentHost,
	| 'branches'
	| 'branch_prompt'
	| 'ask_merge'
	| 'current'
	| 'mail_history'
	| 'models'
> & {
	parent: ConversationOptions;
	place?: OpenedWorkspace;
	checkout?: (
		root: string,
	) => Pick<TeamOptions, 'branches' | 'open_workspace'>;
	children?: (
		parent: string,
		find: (name: string) => ExtensionAgent | undefined,
	) => Pick<
		TeamOptions,
		| 'model_for'
		| 'models'
		| 'mail_history'
		| 'on_turn_end'
		| 'children'
	>;
	model_for?: ModelFor;
	open_workspace?: (name: string) => Promise<OpenedWorkspace>;
	sandboxes?: SandboxPlaces;
	limit?: () => number;
	coordinator?: MailPort;
	on_turn_end?: (agent: ExtensionAgent) => void;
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

type WorkspacePorts = Pick<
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
				? () =>
						(parent.extra_tools?.() ?? []).filter(
							(tool) => tool.inherit !== false,
						)
				: () => [],
		sources: [],
	};
}
