import type { ConversationOptions } from '@svarness/core';
import type { WorkspaceTools } from '@svarness/domain';
import { realpath } from 'node:fs/promises';
import { create_command_runner } from './shell.ts';
import { create_workspace_tools } from './workspace-tools.ts';
import { open_worktree, type WorktreeResult } from './worktree.ts';

export type WorkspacePortsOptions = {
	hidden_env?: () => readonly string[];
	worktrees?: string;
};

export type CheckoutPorts = Required<
	Pick<ConversationOptions, 'writer' | 'shell' | 'views'>
> & {
	tools: Pick<
		WorkspaceTools,
		'read' | 'read_image' | 'read_text' | 'list' | 'codemode'
	>;
};

export async function create_workspace_ports(
	cwd: string,
	options: WorkspacePortsOptions = {},
): Promise<CheckoutPorts> {
	const root = await realpath(cwd);
	const tools = await create_workspace_tools(root);

	return {
		writer: tools.writer,
		...create_command_ports(root, options),
		views: { run: tools.view_script },
		tools: {
			read: tools.read,
			read_image: tools.read_image,
			read_text: tools.read_text,
			list: tools.list,
			codemode: tools.codemode,
		},
	};
}

export function create_command_ports(
	root: string,
	options: Omit<WorkspacePortsOptions, 'worktrees'> = {},
): Pick<CheckoutPorts, 'shell'> {
	return {
		shell: create_command_runner({
			cwd: root,
			hidden_env: options.hidden_env,
		}),
	};
}

export type WorktreeWorkspace = {
	root: string;
	ports: CheckoutPorts;
	branch: string;
	notes: string[];
	intro: string;
	close(): Promise<WorktreeResult>;
};

export function create_worktree_opener(
	cwd: string,
	options: WorkspacePortsOptions = {},
) {
	return async (name: string): Promise<WorktreeWorkspace> => {
		const worktree = await open_worktree(cwd, name, {
			folder: options.worktrees,
		});

		try {
			const ports = await create_workspace_ports(
				worktree.root,
				options,
			);

			return {
				...worktree,
				ports,
				intro: `You work in a git worktree of your own at ${worktree.root}, not in the user's checkout at ${worktree.repo}. Relative paths and commands start in the worktree. A path under ${worktree.repo} means the same path under ${worktree.root}: change it there.`,
			};
		} catch (error) {
			await worktree.close().catch(() => {});
			throw error;
		}
	};
}
