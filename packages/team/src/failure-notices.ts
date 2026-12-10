import type { Agent } from './agent.svelte.ts';
import type { Mail } from './mailbox.svelte.ts';
import { agent_failure_text } from './failure-text.ts';

/**
 * How long a failed agent's result waits for its checkout to close, in
 * milliseconds. Bringing changes back is a few commands and a download:
 * seconds when the provider answers, so 30 seconds lets a slow one still
 * say where the work went, while a sandbox that has stopped answering
 * cannot keep the coordinator and the user from hearing of the failure.
 */
export const failure_wait_ms = 30_000;

type PostResult = (
	from: string,
	post: { kind: 'result'; text: string },
) => Mail;

/**
 * Posts each failed agent's result once: when its checkout has closed, so
 * the result says what became of its work, or after `wait` if closing
 * has not finished, saying so.
 */
export class FailureNotices {
	#posted = new Set<string>();
	readonly #post: PostResult;
	readonly #open: () => boolean;
	readonly #wait: number;

	constructor(
		post: PostResult,
		open: () => boolean,
		wait = failure_wait_ms,
	) {
		this.#post = post;
		this.#open = open;
		this.#wait = wait;
	}

	/** Whether the agent has failed and its result is not posted yet. */
	awaiting(agent: Agent) {
		return agent.status === 'failed' && !this.#posted.has(agent.name);
	}

	watch(agent: Agent) {
		const tell = () => {
			clearTimeout(timer);

			if (this.#posted.has(agent.name) || !this.#open()) return;
			this.#posted.add(agent.name);
			this.#post(agent.name, {
				kind: 'result',
				text: agent_failure_text(agent),
			});
		};

		const timer = setTimeout(tell, this.#wait);

		timer.unref?.();
		void agent.closed.then(tell);
	}
}
