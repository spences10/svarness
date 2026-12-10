import type { Agent } from './agent.svelte.ts';
import {
	branch_outcome_text,
	type BranchLanding,
	type BranchOutcome,
	type BranchPort,
	type MergeQuestion,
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
	readonly #ask?: (branch: MergeQuestion) => Promise<boolean>;

	/**
	 * `tell` posts to the coordinator from the system; `open` is false once
	 * the team is shut down; `ask` asks the user whether to merge a branch
	 * (absent: a branch with no pull request is kept).
	 */
	constructor(
		port: BranchPort | undefined,
		tell: (text: string) => void,
		open: () => boolean,
		ask?: (branch: MergeQuestion) => Promise<boolean>,
	) {
		this.#port = port;
		this.#tell = tell;
		this.#open = open;
		this.#ask = ask;
	}

	/**
	 * Lands the branch of an agent whose checkout is closed: publishes
	 * it, or else asks whether to merge it and merges on a yes. A merge
	 * that is refused, because the checkout has uncommitted changes to
	 * the branch's files or the merge conflicts, keeps the branch, with
	 * the reason in `agent.landed`.
	 */
	async arrived(agent: Agent) {
		const { result } = agent;
		const port = this.#port;

		if (
			!port ||
			!result?.kept ||
			!agent.prompt_branch ||
			!this.#open()
		)
			return;

		agent.branch_state = { phase: 'publishing' };
		const published = await tried(port.publish(result));

		if (published.ok)
			return this.#landed(agent, 'published', published.text);

		if (!this.#ask || !this.#open())
			return this.#landed(agent, 'kept');

		agent.branch_state = { phase: 'asking' };
		let merge: boolean;

		try {
			merge = await this.#ask({
				agent: agent.name,
				branch: result.branch,
				commits: result.commits,
				diffstat: result.diffstat,
			});
		} catch (error) {
			return this.#landed(
				agent,
				'kept',
				error instanceof Error ? error.message : String(error),
			);
		}

		if (!merge || !this.#open()) return this.#landed(agent, 'kept');

		agent.branch_state = { phase: 'merging' };
		const merged = await tried(port.merge(result));

		if (merged.ok) this.#landed(agent, 'merged', merged.text);
		else this.#landed(agent, 'kept', merged.reason);
	}

	#landed(agent: Agent, landing: BranchLanding, detail = '') {
		const { result } = agent;

		if (!result) return;
		agent.branch_state = { phase: landing };
		agent.landed = detail;

		if (this.#open())
			this.#tell(
				branch_outcome_text(agent.name, result, landing, detail),
			);
	}
}
