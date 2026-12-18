import type { ExtensionAgent as Agent } from 'svarness';

export type TurnActivity = (
	state: 'started' | 'finished' | 'failed' | 'stopped',
) => void;

// New turns and returning waiters share the root team's FIFO queue.
export class Scheduler {
	readonly #limit: () => number;
	readonly #running = new Set<Agent>();
	readonly #ready = new Map<Agent, () => void>();
	readonly #resuming = new Map<Agent, Promise<void>>();

	constructor(limit: () => number) {
		this.#limit = limit;
	}

	// A conversation can become idle one microtask before its result is posted.
	finishing(agent: Agent) {
		return this.#running.has(agent);
	}

	queue(agent: Agent, ended: () => void, activity?: TurnActivity) {
		if (
			agent.status !== 'queued' ||
			this.#ready.has(agent) ||
			this.#running.has(agent)
		)
			return;
		this.#ready.set(agent, () => {
			if (agent.status !== 'queued') return;
			this.#running.add(agent);
			const turn = agent.run();
			activity?.('started');
			void turn.finally(() => {
				const { status } = agent;
				activity?.(
					status === 'failed' || status === 'stopped'
						? status
						: 'finished',
				);
				this.#running.delete(agent);
				ended();
				this.#start();
			});
		});
		this.#start();
	}

	async waiting<T>(
		agent: Agent,
		mail: Promise<T>,
		signal: AbortSignal,
	) {
		// The inbox has registered its waiter before a queued worker can run.
		if (this.#running.delete(agent)) this.#start();
		const result = await mail;
		if (
			agent.accepts_messages &&
			!signal.aborted &&
			!this.#running.has(agent)
		)
			await (this.#resuming.get(agent) ??
				this.#resume(agent, signal));
		return result;
	}

	#resume(agent: Agent, signal: AbortSignal) {
		const { resolve, promise } = Promise.withResolvers<void>();
		this.#resuming.set(agent, promise);
		const finish = () => {
			signal.removeEventListener('abort', finish);
			this.#ready.delete(agent);
			this.#resuming.delete(agent);
			if (!signal.aborted && agent.accepts_messages)
				this.#running.add(agent);
			resolve();
		};
		signal.addEventListener('abort', finish, { once: true });
		this.#ready.set(agent, finish);
		this.#start();
		return promise;
	}

	#start() {
		for (const [agent, start] of this.#ready) {
			if (this.#running.size >= this.#limit()) break;
			this.#ready.delete(agent);
			start();
		}
	}
}
