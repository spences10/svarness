import type {
	ConversationOptions,
	WorkspaceTools,
} from '@svarness/core';
import { realpath } from 'node:fs/promises';
import { run_check } from './check.ts';
import type { Guardrails } from './guardrails.ts';
import type { LoadedPolicy } from './policy.ts';
import { rule_writer } from './rules.ts';
import { create_command_runner } from './shell.ts';
import { create_workspace_tools } from './workspace-tools.ts';
import { open_worktree, type WorktreeResult } from './worktree.ts';

export type WorkspacePortsOptions = {
	/** Read on every call, so they follow the settings. */
	guardrails: () => Guardrails;
	/** The policy whose coding rules each change and command meets. */
	policy: () => LoadedPolicy;
	allowlist?: () => readonly string[];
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
 * them for the user's own checkout: the guarded read tools and writer
 * (with coding rules), the shell with its allowlist, destructive-command
 * review and hidden environment, the check, and the view runner.
 */
export async function create_workspace_ports(
	cwd: string,
	options: WorkspacePortsOptions,
): Promise<CheckoutPorts> {
	const root = await realpath(cwd);

	const tools = await create_workspace_tools(root, {
		guardrails: options.guardrails,
	});

	return {
		writer: rule_writer(tools.writer, options.policy),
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
	options: Omit<WorkspacePortsOptions, 'worktrees'>,
): Pick<CheckoutPorts, 'checker' | 'shell'> {
	return {
		checker: (argv, signal) => run_check(root, argv, signal),
		shell: create_command_runner({
			cwd: root,
			guardrails: options.guardrails,
			policy: options.policy,
			allowlist: options.allowlist,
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
	close(): Promise<WorktreeResult>;
};

/**
 * Opens a worktree of the repository `cwd` is in for the named agent
 * and roots its ports there, under the same guardrails as `cwd`'s.
 */
export function create_worktree_opener(
	cwd: string,
	options: WorkspacePortsOptions,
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

			return { ...worktree, ports };
		} catch (error) {
			await worktree.close().catch(() => {});
			throw error;
		}
	};
}
