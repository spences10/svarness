import type { Agent, BranchLanding, MergeQuestion } from './agent.ts';
import { branch_outcome_text } from './branch-review.ts';
import { error_text } from './checked-tool.ts';
import type { BranchOutcome, BranchPort } from './checkout.ts';

export class BranchDesk {
	readonly #in_flight = new Set<Promise<BranchOutcome>>();
	readonly #port?: BranchPort;
	readonly #tell: (text: string) => void;
	readonly #open: () => boolean;
	readonly #invalidate?: () => void;
	readonly #ask?: (branch: MergeQuestion) => Promise<boolean>;

	constructor(
		port: BranchPort | undefined,
		tell: (text: string) => void,
		open: () => boolean,
		ask?: (branch: MergeQuestion) => Promise<boolean>,
		invalidate?: () => void,
	) {
		this.#port = port;
		this.#tell = tell;
		this.#open = open;
		this.#ask = ask;
		this.#invalidate = invalidate;
	}

	// Keep the parent checkout alive for Git operations, not pending UI prompts.
	drain() {
		return Promise.allSettled(this.#in_flight);
	}

	async #run(
		operation: Promise<BranchOutcome>,
	): Promise<BranchOutcome> {
		this.#in_flight.add(operation);
		try {
			return await operation;
		} catch (error) {
			return {
				ok: false,
				reason: error_text(error),
			};
		} finally {
			this.#in_flight.delete(operation);
		}
	}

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
		this.#invalidate?.();
		const published = await this.#run(port.publish(result));

		if (published.ok)
			return this.#landed(agent, 'published', published.text);

		if (!this.#ask || !this.#open())
			return this.#landed(agent, 'kept');

		agent.branch_state = { phase: 'asking' };
		this.#invalidate?.();
		let merge: boolean;

		try {
			merge = await this.#ask({
				agent: agent.name,
				branch: result.branch,
				commits: result.commits,
				diffstat: result.diffstat,
			});
		} catch (error) {
			return this.#landed(agent, 'kept', error_text(error));
		}

		if (!merge || !this.#open()) return this.#landed(agent, 'kept');

		agent.branch_state = { phase: 'merging' };
		this.#invalidate?.();
		const merged = await this.#run(port.merge(result));

		if (merged.ok) this.#landed(agent, 'merged', merged.text);
		else this.#landed(agent, 'kept', merged.reason);
	}

	#landed(agent: Agent, landing: BranchLanding, detail = '') {
		const { result } = agent;

		if (!result) return;
		agent.branch_state = { phase: landing };
		agent.landed = detail;
		this.#invalidate?.();

		if (this.#open())
			this.#tell(
				branch_outcome_text(agent.name, result, landing, detail),
			);
	}
}
