import type { WorkspaceResult } from './agent.svelte.ts';

/** What the user did with an agent's branch. */
export type BranchChoice = 'merge' | 'keep' | 'discard';

/** What merging or discarding did, or why it did not happen. */
export type BranchOutcome =
	| { ok: true; text: string }
	| { ok: false; reason: string };

/**
 * What a review does with an agent's kept branch, in the checkout the
 * team works for. `@svarness/local` has an implementation.
 */
export type BranchPort = {
	/** `git diff` of the branch against the commit it started from. */
	diff(result: WorkspaceResult): Promise<string>;
	/** Into the checkout's current branch; refuses and changes nothing on a conflict. */
	merge(result: WorkspaceResult): Promise<BranchOutcome>;
	discard(result: WorkspaceResult): Promise<BranchOutcome>;
};

/**
 * What the coordinator is told when the user has decided, so it can carry
 * on. `detail` is what merging or discarding reported.
 */
export function branch_outcome_text(
	agent: string,
	result: WorkspaceResult,
	choice: BranchChoice,
	detail = '',
) {
	const { branch, commits } = result;
	const own = `${commits} commit${commits === 1 ? '' : 's'}`;

	const done = {
		merge: 'merged it into their checkout',
		keep: 'kept the branch without merging it',
		discard: 'discarded it',
	}[choice];

	return [
		`The user reviewed ${branch} (${own} by agent ${agent}) and ${done}.`,
		detail,
		choice === 'merge'
			? 'Its changes are in the checkout now.'
			: 'Its changes are not in the checkout.',
	]
		.filter(Boolean)
		.join(' ');
}
