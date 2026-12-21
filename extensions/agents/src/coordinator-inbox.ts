import type {
	ExtensionInbox,
	Mail,
	ExtensionDelivery as OnDelivery,
} from 'svarness';
import { team_display } from './support.ts';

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
	#queued: ExtensionInbox<Mail>;
	#format: (mail: Mail) => string;
	#waiters = new Set<Waiter>();

	constructor(
		queue: ExtensionInbox<Mail>,
		format: (mail: Mail) => string,
	) {
		this.#queued = queue;
		this.#format = format;
	}

	deliver(mail: Mail, on_delivery?: OnDelivery) {
		for (const waiter of this.#waiters)
			if (from_any(waiter.from, mail)) {
				this.#waiters.delete(waiter);
				on_delivery?.('inbox');
				waiter.resolve([mail]);

				return;
			}

		this.#queued.deliver(
			mail,
			this.#format(mail),
			mail,
			on_delivery,
			team_display(mail),
		);
	}

	wait(
		from: ReadonlySet<string> | undefined,
		idle: () => boolean,
		ms: number,
		signal: AbortSignal,
	): Promise<Mail[]> | Mail[] {
		const ready = this.#queued.take((mail) => from_any(from, mail));

		if (ready.length || idle() || signal.aborted) return ready;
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

	detach() {
		this.#queued.interrupt();
		this.dispose();
	}

	dispose() {
		for (const waiter of this.#waiters) waiter.resolve([]);
	}
}
