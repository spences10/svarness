import type { WorkspaceResult } from './agent.svelte.ts';

/** How an agent's branch landed: a pull request, a merge, or left as it is. */
export type BranchLanding = 'published' | 'merged' | 'kept';

/** What publishing or merging did, or why it did not happen. */
export type BranchOutcome =
	| { ok: true; text: string }
	| { ok: false; reason: string };

/**
 * How an agent's kept branch lands, in the checkout the team works for.
 * `@svarness/local` has an implementation.
 */
export type BranchPort = {
	/** Pushes it and opens a pull request, whose URL is the text; refuses when it cannot. */
	publish(result: WorkspaceResult): Promise<BranchOutcome>;
	/** Into the checkout's current branch; refuses and changes nothing on a conflict. */
	merge(result: WorkspaceResult): Promise<BranchOutcome>;
};

/** What the user is shown of a branch when asked whether to merge it. */
export type MergeQuestion = {
	/** The agent's name. */
	agent: string;
	branch: string;
	commits: number;
	diffstat: string;
};

/**
 * What the coordinator is told once the branch has landed, so it can
 * carry on. `detail` is the pull request's URL, what merging reported,
 * or why a kept branch was not merged (empty: the user said no, or there
 * was nobody to ask).
 */
export function branch_outcome_text(
	agent: string,
	result: WorkspaceResult,
	landing: BranchLanding,
	detail = '',
) {
	const { branch, commits } = result;
	const own = `${branch} (${commits} commit${commits === 1 ? '' : 's'} by agent ${agent})`;

	return {
		published: `${own} is pushed and a pull request is open: ${detail} Its changes are not in the checkout.`,
		merged: `The user merged ${own} into their checkout. ${detail} Its changes are in the checkout now.`,
		kept: detail
			? `${own} was not merged: ${detail} The branch is kept, and its changes are not in the checkout.`
			: `${own} was kept without merging it. Its changes are not in the checkout.`,
	}[landing];
}
