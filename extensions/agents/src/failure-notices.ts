import type { ExtensionAgent as Agent } from 'svarness';
import { agent_failure_text } from './failure-text.ts';
import type { Mail } from './mailbox.ts';

export const failure_wait_ms = 30_000;

type PostResult = (
	from: string,
	post: { kind: 'result'; text: string },
) => Mail;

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
