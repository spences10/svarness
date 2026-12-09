import type { CommandRun } from './command-contracts.ts';
import type { FileChange } from './contracts.ts';
import type { Conversation } from './conversation.svelte.ts';

/**
 * The branch an agent left, waiting for the user to merge it, keep it or
 * discard it. Nothing waits on it: the agent has finished.
 */
export type BranchReview = {
	/** `agents/<name>`. */
	branch: string;
	commits: number;
	/** `git diff --stat` of its commits. */
	diffstat: string;
	/** `git diff` against the commit it started from; empty while loading. */
	diff: string;
	loading: boolean;
	/** A merge or discard is under way. */
	busy: boolean;
	/** Why the last merge or discard did not happen, or why the diff is missing. */
	error?: string;
	/** Into the checkout's current branch; on a refusal the review stays. */
	merge(): void;
	/** Leaves the branch as it is. */
	keep(): void;
	discard(): void;
};

/**
 * One change, command or branch waiting for the user, from this
 * conversation or from an agent's. Exactly one of `change`, `run` and
 * `branch` is set. For a branch, `approve` and `approve_all` merge and
 * `decline` keeps it.
 */
export type ReviewItem = {
	/** The agent it waits for; absent for the conversation's own. */
	agent?: string;
	change?: FileChange;
	run?: CommandRun;
	branch?: BranchReview;
	/** When it began waiting, to order reviews by arrival. */
	asked_at: number;
	approve(after?: string): void;
	/** Applies it and switches the edit mode to auto. */
	approve_all(after?: string): void;
	decline(): void;
};

export type ReviewOptions = {
	agent?: string;
	/** Switches the edit mode to auto on approve_all; default: the conversation's own. */
	auto?: () => void;
};

type Waiting = Pick<
	Conversation,
	| 'pending'
	| 'pending_command'
	| 'approve'
	| 'approve_all'
	| 'decline'
>;

/** The change or command a conversation waits on, as one review item. */
export function review_item(
	chat: Waiting,
	{ agent, auto }: ReviewOptions = {},
): ReviewItem | undefined {
	const change = chat.pending;
	const run = change ? undefined : chat.pending_command;
	const waiting = change ?? run;

	if (!waiting) return undefined;

	return {
		agent,
		change,
		run,
		asked_at: waiting.asked_at ?? 0,
		approve: (after) => chat.approve(after),
		// An agent follows its parent's mode, so approving all switches that.
		approve_all: (after) => {
			if (auto) {
				auto();
				chat.approve(after);
			} else chat.approve_all(after);
		},
		decline: () => chat.decline(),
	};
}

/**
 * Everything waiting for the user in a conversation and in the ones its
 * `review_sources` add (a team's agents), in the order they arrived.
 */
export function reviews_of(
	chat: Waiting & Pick<Conversation, 'review_sources'>,
): ReviewItem[] {
	const own = review_item(chat);

	return [...(own ? [own] : []), ...(chat.review_sources?.() ?? [])]
		.map((item, order) => ({ item, order }))
		.sort(
			(a, b) =>
				a.item.asked_at - b.item.asked_at || a.order - b.order,
		)
		.map(({ item }) => item);
}
