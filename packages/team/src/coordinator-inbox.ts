import type { Conversation } from '@svarness/core';
import { delivered_text, type Mail } from './mailbox.svelte.ts';

/** What the team needs of the coordinator's conversation. */
export type CoordinatorPort = Pick<
	Conversation,
	'phase' | 'queue' | 'enqueue' | 'review_sources' | 'mode'
>;

type Waiter = {
	from?: ReadonlySet<string>;
	// True when none of the agents it waits on can post any more.
	idle: () => boolean;
	resolve: (mail: Mail[]) => void;
};

const from_any = (
	from: ReadonlySet<string> | undefined,
	mail: Mail,
) => !from || from.has(mail.from);

/**
 * Brings `result` and `question` messages to the coordinator, each once:
 * to an agent_wait call waiting for its sender, or else into the
 * coordinator's queue, as steering while a reply runs and as a message
 * that starts a turn when idle. agent_wait takes back what is still queued.
 */
export class CoordinatorInbox {
	#port?: CoordinatorPort;
	// Delivered to nobody yet: there is no coordinator conversation.
	#pending: Mail[] = [];
	// In the coordinator's queue, by queue item id, until it is sent.
	#queued = new Map<number, Mail>();
	#waiters = new Set<Waiter>();

	constructor(port?: CoordinatorPort) {
		this.#port = port;
	}

	deliver(mail: Mail) {
		for (const waiter of this.#waiters)
			if (from_any(waiter.from, mail)) {
				this.#waiters.delete(waiter);
				waiter.resolve([mail]);

				return;
			}

		const port = this.#port;

		if (!port) {
			this.#pending.push(mail);

			return;
		}

		// Forget what the queue has sent since.
		for (const id of this.#queued.keys())
			if (!port.queue.items.some((item) => item.id === id))
				this.#queued.delete(id);
		const text = delivered_text(mail);

		// queue.add while busy, not enqueue: a message must not continue a
		// turn paused at its tool round limit.
		const item =
			port.phase === 'idle'
				? port.enqueue(text, [], 'message', undefined, mail.commands)
				: port.queue.add(
						text,
						[],
						port.phase === 'replying' ? 'steer' : 'message',
						undefined,
						mail.commands,
					);

		if (item) this.#queued.set(item.id, mail);
	}

	/** Messages from `from` that its model has not seen yet, taken back. */
	take(from?: ReadonlySet<string>): Mail[] {
		const taken = this.#pending.filter((mail) =>
			from_any(from, mail),
		);

		this.#pending = this.#pending.filter(
			(mail) => !taken.includes(mail),
		);

		for (const [id, mail] of this.#queued) {
			if (!from_any(from, mail)) continue;
			this.#queued.delete(id);

			if (this.#port?.queue.take(id)) taken.push(mail);
		}

		return taken.sort((a, b) => a.time - b.time);
	}

	/**
	 * The first messages from `from`: those not seen yet, else the next one
	 * posted. Empty at the timeout, when the turn stops, or once `idle`.
	 */
	wait(
		from: ReadonlySet<string> | undefined,
		idle: () => boolean,
		ms: number,
		signal: AbortSignal,
	): Promise<Mail[]> {
		const ready = this.take(from);

		if (ready.length || idle() || signal.aborted)
			return Promise.resolve(ready);
		const { promise, resolve } = Promise.withResolvers<Mail[]>();

		const waiter: Waiter = {
			from,
			idle,
			resolve: (mail) => {
				clearTimeout(timer);
				signal.removeEventListener('abort', end);
				this.#waiters.delete(waiter);
				resolve(mail);
			},
		};

		const end = () => waiter.resolve([]);
		const timer = setTimeout(end, ms);

		signal.addEventListener('abort', end);
		this.#waiters.add(waiter);

		return promise;
	}

	/** Ends the waits whose agents can no longer post. */
	recheck() {
		for (const waiter of this.#waiters)
			if (waiter.idle()) waiter.resolve([]);
	}

	dispose() {
		for (const waiter of this.#waiters) waiter.resolve([]);
	}
}
