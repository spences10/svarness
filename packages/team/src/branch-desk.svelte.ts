import type { BranchReview, ReviewItem } from '@svarness/core';
import type { Agent } from './agent.svelte.ts';
import {
	branch_outcome_text,
	type BranchChoice,
	type BranchPort,
} from './branch-review.ts';

// Where a branch's review stands once the user has chosen.
const decided = {
	merge: 'merged',
	keep: 'kept',
	discard: 'discarded',
} as const;

/**
 * The user's review of the branches the team's agents leave: loads the
 * diff when a branch arrives, applies the choice, and tells the
 * coordinator.
 */
export class BranchDesk {
	readonly #port?: BranchPort;
	readonly #agent: (name: string) => Agent;
	readonly #tell: (text: string) => void;
	readonly #open: () => boolean;

	/**
	 * `tell` posts to the coordinator from the system; `open` is false once
	 * the team is shut down.
	 */
	constructor(
		port: BranchPort | undefined,
		agent: (name: string) => Agent,
		tell: (text: string) => void,
		open: () => boolean,
	) {
		this.#port = port;
		this.#agent = agent;
		this.#tell = tell;
		this.#open = open;
	}

	/** The branch of an agent whose checkout is closed goes to the user. */
	async arrived(agent: Agent) {
		const { result } = agent;

		if (!this.#port || !result?.kept || !this.#open()) return;
		const asked_at = Date.now();

		agent.branch_state = { phase: 'loading', diff: '', asked_at };

		try {
			const diff = await this.#port.diff(result);

			agent.branch_state = { phase: 'ready', diff, asked_at };
		} catch (error) {
			agent.branch_state = {
				phase: 'ready',
				diff: '',
				asked_at,
				error: `The diff could not be read: ${
					error instanceof Error ? error.message : String(error)
				}`,
			};
		}
	}

	/**
	 * The review of an agent's kept branch while the user has not decided,
	 * as the review panel shows it; undefined once decided or without one.
	 */
	item(agent: Agent): ReviewItem | undefined {
		const { branch_state: state, result } = agent;

		if (
			!state ||
			!result ||
			(state.phase !== 'loading' &&
				state.phase !== 'ready' &&
				state.phase !== 'busy')
		)
			return undefined;

		const act = (choice: BranchChoice) => () =>
			void this.decide(agent.name, choice).catch(() => {});

		const branch: BranchReview = {
			branch: result.branch,
			commits: result.commits,
			diffstat: result.diffstat,
			diff: state.diff,
			loading: state.phase === 'loading',
			busy: state.phase === 'busy',
			error: state.error,
			merge: act('merge'),
			keep: act('keep'),
			discard: act('discard'),
		};

		return {
			agent: agent.name,
			branch,
			asked_at: state.asked_at,
			approve: act('merge'),
			approve_all: act('merge'),
			decline: act('keep'),
		};
	}

	/**
	 * The user's choice about an agent's branch: merge it into the
	 * checkout, keep it, or delete it. A merge that is refused, because the
	 * checkout has uncommitted changes to its files or the merge conflicts,
	 * leaves the review open with the reason and the branch as it is.
	 * Otherwise the coordinator is told the outcome by a message from the
	 * system. Rejects when no branch of that agent waits to be decided.
	 */
	async decide(name: string, choice: BranchChoice) {
		const agent = this.#agent(name);
		const { result, branch_state: state } = agent;
		const port = this.#port;

		if (!result || !port || state?.phase !== 'ready')
			throw new Error(`No branch of ${name} is ready for review.`);

		agent.branch_state = {
			...state,
			phase: 'busy',
			error: undefined,
		};

		const outcome =
			choice === 'keep'
				? { ok: true as const, text: '' }
				: await port[choice](result).catch((error) => ({
						ok: false as const,
						reason:
							error instanceof Error ? error.message : String(error),
					}));

		if (!outcome.ok) {
			agent.branch_state = {
				...state,
				phase: 'ready',
				error: outcome.reason,
			};

			return;
		}

		agent.branch_state = {
			...state,
			phase: decided[choice],
			error: undefined,
		};

		if (this.#open())
			this.#tell(
				branch_outcome_text(name, result, choice, outcome.text),
			);
	}
}
