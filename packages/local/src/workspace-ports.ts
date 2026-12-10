import type {
	ConversationOptions,
	WorkspaceTools,
} from '@svarness/core';
import { realpath } from 'node:fs/promises';
import { run_check } from './check.ts';
import { create_command_runner } from './shell.ts';
import { create_workspace_tools } from './workspace-tools.ts';
import { open_worktree, type WorktreeResult } from './worktree.ts';

export type WorkspacePortsOptions = {
	/** Read on every call, so it follows the settings. */
	hidden_env?: () => readonly string[];
	/** Where worktrees live; see `open_worktree`. */
	worktrees?: string;
};

export type CheckoutPorts = Required<
	Pick<ConversationOptions, 'writer' | 'shell' | 'checker' | 'views'>
> & {
	/** Read, list and codemode in the checkout, for the model. */
	tools: Pick<WorkspaceTools, 'read' | 'list' | 'codemode'>;
};

/**
 * The ports of a conversation working in `cwd`, built as the app builds
 * them for the user's own checkout: the read tools and writer, the shell
 * with its hidden environment, the check, and the view runner.
 */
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
			list: tools.list,
			codemode: tools.codemode,
		},
	};
}

/**
 * The check and the shell for `root`: what the app also builds for the
 * user's own checkout, so the two cannot differ.
 */
export function create_command_ports(
	root: string,
	options: Omit<WorkspacePortsOptions, 'worktrees'> = {},
): Pick<CheckoutPorts, 'checker' | 'shell'> {
	return {
		checker: (argv, signal) => run_check(root, argv, signal),
		shell: create_command_runner({
			cwd: root,
			hidden_env: options.hidden_env,
		}),
	};
}

/** An agent's own checkout with its ports; the shape `Team` opens. */
export type WorktreeWorkspace = {
	/** The checkout's folder. */
	root: string;
	ports: CheckoutPorts;
	branch: string;
	notes: string[];
	/** What the agent is told with its task: where it works. */
	intro: string;
	close(): Promise<WorktreeResult>;
};

/**
 * Opens a worktree of the repository `cwd` is in for the named agent
 * and roots its ports there.
 */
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
