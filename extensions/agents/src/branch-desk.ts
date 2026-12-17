import type { ExtensionAgent as Agent } from 'svarness';
import type {
	BranchLanding,
	BranchOutcome,
	BranchPort,
	MergeQuestion,
} from 'svarness';
import { branch_outcome_text } from './branch-review.ts';

const tried = (outcome: Promise<BranchOutcome>) =>
	outcome.catch((error): BranchOutcome => ({
		ok: false,
		reason: error instanceof Error ? error.message : String(error),
	}));

export class BranchDesk {
	readonly #port?: BranchPort;
	readonly #tell: (text: string) => void;
	readonly #open: () => boolean;
	readonly #ask?: (branch: MergeQuestion) => Promise<boolean>;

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
