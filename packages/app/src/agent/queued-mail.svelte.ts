import type { Conversation } from '@svarness/core';
import type { QueueMail } from '@svarness/domain';
import type { ExtensionDelivery as OnDelivery } from '@svarness/domain/harness-api';

export type MailPort = Pick<Conversation, 'enqueue' | 'queue'>;

export function enqueue_mail(
	chat: MailPort,
	text: string,
	source?: QueueMail,
	on_delivery?: OnDelivery,
) {
	const item = chat.enqueue(text, [], 'steer', undefined, source);

	if (item && on_delivery)
		chat.queue.on_consumed(
			item.id,
			() => on_delivery('steer'),
			() => on_delivery('failed'),
		);
	on_delivery?.(item ? 'queued' : 'failed');

	return item;
}

type QueuedLetter<T> = {
	mail: T;
	id?: number;
	on_delivery?: OnDelivery;
};

export class QueuedMail<T> {
	#chat?: MailPort;
	readonly #current?: () => boolean;
	#entries = $state.raw<QueuedLetter<T>[]>([]);

	constructor(chat?: MailPort, current?: () => boolean) {
		this.#current = current;
		this.#chat = chat;
	}

	// Without a conversation, only an explicit inbox read consumes mail.
	get pending() {
		const queue = this.#chat?.queue;

		if (!queue) return this.#entries;

		const ids: ReadonlySet<number> = new Set(
			queue.items.map((item) => item.id),
		);

		return this.#entries.filter(
			({ id }) => id !== undefined && ids.has(id),
		);
	}

	deliver(
		mail: T,
		text: string,
		source?: QueueMail,
		on_delivery?: OnDelivery,
	) {
		if (this.#current && !this.#current()) {
			on_delivery?.('failed');

			return;
		}

		const id =
			this.#chat &&
			enqueue_mail(this.#chat, text, source, on_delivery)?.id;

		if (!this.#chat) on_delivery?.('queued');
		this.#entries = [...this.pending, { mail, id, on_delivery }];
	}

	detach(matches?: (mail: T) => boolean) {
		const taken: QueuedLetter<T>[] = [];
		const remaining: QueuedLetter<T>[] = [];

		for (const entry of this.pending) {
			if (matches && !matches(entry.mail)) remaining.push(entry);
			else {
				if (entry.id !== undefined) this.#chat?.queue.take(entry.id);
				taken.push(entry);
			}
		}

		this.#entries = remaining;

		return taken;
	}

	interrupt = () => {
		for (const { on_delivery } of this.detach())
			on_delivery?.('unconfirmed');
	};

	take(matches?: (mail: T) => boolean) {
		return this.detach(matches).map(({ mail, on_delivery }) => {
			on_delivery?.('inbox');

			return mail;
		});
	}
}
