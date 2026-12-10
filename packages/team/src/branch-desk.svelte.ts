import type { ReviewItem } from '@svarness/core';
import type { Agent } from './agent.svelte.ts';
import {
	branch_outcome_text,
	type BranchLanding,
	type BranchOutcome,
	type BranchPort,
} from './branch-review.ts';

// A port that throws has refused, with what it threw as the reason.
const tried = (outcome: Promise<BranchOutcome>) =>
	outcome.catch((error): BranchOutcome => ({
		ok: false,
		reason: error instanceof Error ? error.message : String(error),
	}));

/**
 * Lands the branches the team's agents leave. A pull request is opened
 * when one can be, and the user is only told. Otherwise the user is
 * asked once whether to merge it. The coordinator is told the outcome.
 */
export class BranchDesk {
	readonly #port?: BranchPort;
	readonly #tell: (text: string) => void;
	readonly #open: () => boolean;

	/**
	 * `tell` posts to the coordinator from the system; `open` is false once
	 * the team is shut down.
	 */
	constructor(
		port: BranchPort | undefined,
		tell: (text: string) => void,
		open: () => boolean,
	) {
		this.#port = port;
		this.#tell = tell;
		this.#open = open;
	}

	/** The branch of an agent whose checkout is closed is landed. */
	async arrived(agent: Agent) {
		const { result } = agent;

		if (
			!this.#port ||
			!result?.kept ||
			!agent.prompt_branch ||
			!this.#open()
		)
			return;
		const asked_at = Date.now();

		agent.branch_state = { phase: 'publishing', asked_at };
		const published = await tried(this.#port.publish(result));

		if (published.ok)
			this.#landed(agent, 'published', published.text);
		// No pull request can do the reviewing: the user is asked.
		else agent.branch_state = { phase: 'ready', asked_at };
	}

	#landed(agent: Agent, landing: BranchLanding, detail = '') {
		const { branch_state: state, result } = agent;

		if (!state || !result) return;
		agent.branch_state = {
			...state,
			phase: landing,
			error: undefined,
		};
		agent.landed = detail;

		if (this.#open())
			this.#tell(
				branch_outcome_text(agent.name, result, landing, detail),
			);
	}

	/**
	 * The question about an agent's branch while the user has not answered
	 * it, as the review panel shows it; undefined otherwise.
	 */
	item(agent: Agent): ReviewItem | undefined {
		const { branch_state: state, result } = agent;

		if (
			!result ||
			(state?.phase !== 'ready' && state?.phase !== 'busy')
		)
			return undefined;

		const act = (merge: boolean) => () =>
			void this.#decide(agent, merge);

		return {
			agent: agent.name,
			branch: {
				branch: result.branch,
				commits: result.commits,
				diffstat: result.diffstat,
				busy: state.phase === 'busy',
				error: state.error,
			},
			asked_at: state.asked_at,
			approve: act(true),
			approve_all: act(true),
			decline: act(false),
		};
	}

	// The user's answer: merge the branch into the checkout, or leave it.
	// A merge that is refused, because the checkout has uncommitted
	// changes to its files or the merge conflicts, leaves the question
	// open with the reason and the branch as it is.
	async #decide(agent: Agent, merge: boolean) {
		const { result, branch_state: state } = agent;
		const port = this.#port;

		if (!result || !port || state?.phase !== 'ready') return;

		if (!merge) return this.#landed(agent, 'kept');
		agent.branch_state = {
			...state,
			phase: 'busy',
			error: undefined,
		};
		const outcome = await tried(port.merge(result));

		if (outcome.ok) this.#landed(agent, 'merged', outcome.text);
		else
			agent.branch_state = {
				...state,
				phase: 'ready',
				error: outcome.reason,
			};
	}
}
