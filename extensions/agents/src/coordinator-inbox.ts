import type { Conversation } from '@svarness/core';
import { delivered_text, type Mail } from './mailbox.svelte.ts';

export type CoordinatorPort = Pick<
	Conversation,
	'phase' | 'queue' | 'enqueue'
>;

type Waiter = {
	from?: ReadonlySet<string>;
	idle: () => boolean;
	resolve: (mail: Mail[]) => void;
};

const from_any = (
	from: ReadonlySet<string> | undefined,
	mail: Mail,
) => !from || from.has(mail.from);

export class CoordinatorInbox {
	#port?: CoordinatorPort;
	#pending: Mail[] = [];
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

		for (const id of this.#queued.keys())
			if (!port.queue.items.some((item) => item.id === id))
				this.#queued.delete(id);
		const text = delivered_text(mail);

		const item =
			port.phase === 'idle'
				? port.enqueue(text, [], 'message', undefined, mail)
				: port.queue.add(
						text,
						[],
						port.phase === 'replying' ? 'steer' : 'message',
						undefined,
						mail,
					);

		if (item) this.#queued.set(item.id, mail);
	}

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

	recheck() {
		for (const waiter of this.#waiters)
			if (waiter.idle()) waiter.resolve([]);
	}

	dispose() {
		for (const waiter of this.#waiters) waiter.resolve([]);
	}
}
