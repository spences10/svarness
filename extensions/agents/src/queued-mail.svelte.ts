import type { Conversation } from '@svarness/core';
import type { Mail } from './mailbox.svelte.ts';

export type MailPort = Pick<Conversation, 'enqueue' | 'queue'>;

export const enqueue_mail = (
	chat: MailPort,
	text: string,
	team?: Mail,
) => chat.enqueue(text, [], 'steer', undefined, team);

type QueuedLetter<T> = { mail: T; id?: number };

export class QueuedMail<T> {
	#chat?: MailPort;
	#entries = $state.raw<QueuedLetter<T>[]>([]);

	constructor(chat?: MailPort) {
		this.#chat = chat;
	}

	// Without a conversation, only an explicit inbox read consumes mail.
	get pending() {
		const queue = this.#chat?.queue;

		if (!queue) return this.#entries;
		const ids = new Set(queue.items.map((item) => item.id));

		return this.#entries.filter(
			({ id }) => id !== undefined && ids.has(id),
		);
	}

	deliver(mail: T, text: string, team?: Mail) {
		const id = this.#chat && enqueue_mail(this.#chat, text, team)?.id;
		this.#entries = [...this.pending, { mail, id }];
	}

	take(matches?: (mail: T) => boolean) {
		const taken: T[] = [];
		const remaining: QueuedLetter<T>[] = [];

		for (const entry of this.pending) {
			if (matches && !matches(entry.mail)) remaining.push(entry);
			else {
				if (entry.id !== undefined) this.#chat?.queue.take(entry.id);
				taken.push(entry.mail);
			}
		}

		this.#entries = remaining;

		return taken;
	}
}
