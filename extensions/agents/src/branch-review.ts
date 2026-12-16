import type { WorkspaceResult } from './agent.svelte.ts';

export type BranchLanding = 'published' | 'merged' | 'kept';

export type BranchOutcome =
	| { ok: true; text: string }
	| { ok: false; reason: string };

export type BranchPort = {
	publish(result: WorkspaceResult): Promise<BranchOutcome>;
	merge(result: WorkspaceResult): Promise<BranchOutcome>;
};

export type MergeQuestion = {
	agent: string;
	branch: string;
	commits: number;
	diffstat: string;
};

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
