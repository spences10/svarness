import type {
	ConversationOptions,
	WorkspaceTools,
	WorkspaceWriter,
} from '@svarness/core';
import { realpath } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { run_check } from './check.ts';
import { inside, type Guardrails } from './guardrails.ts';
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
	/** What the agent is told with its task: where it works. */
	intro: string;
	close(): Promise<WorktreeResult>;
};

// The user's checkout and the agent's worktree are the same project in
// two folders. A write into the user's is the agent using the wrong one:
// it is refused with the path in its own, and the user is not asked.
const own_checkout = (
	writer: WorkspaceWriter,
	{ repo, root }: { repo: string; root: string },
): WorkspaceWriter => ({
	...writer,
	async resolve(path, signal) {
		const target = await writer.resolve(path, signal);

		if (inside(target.path, repo))
			throw new Error(
				`${target.path} is in the user's checkout, not in your worktree. Write ${join(root, relative(repo, target.path))} instead.`,
			);

		return target;
	},
});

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

			return {
				...worktree,
				ports: {
					...ports,
					writer: own_checkout(ports.writer, worktree),
				},
				intro: `You work in a git worktree of your own at ${worktree.root}, not in the user's checkout at ${worktree.repo}. Relative paths and commands start in the worktree. A path under ${worktree.repo} means the same path under ${worktree.root}: change it there.`,
			};
		} catch (error) {
			await worktree.close().catch(() => {});
			throw error;
		}
	};
}
