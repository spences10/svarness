import { commands_summary, team_header } from '@svarness/core';
import type { Mail, MailKind, MailOutcome } from '@svarness/domain';

export type { Mail, MailKind } from '@svarness/domain';

import { coordinator } from '@svarness/domain';

export { coordinator, everyone } from '@svarness/domain';

export const system = 'system';

export type MailHistory = {
	load(): Mail[];
	save(mail: Mail, delivery: Mail['deliveries'][number]): void;
};

export function notify_coordinator(
	team: {
		post(from: string, post: { kind: MailKind; text: string }): Mail;
	},
	text: string,
) {
	return team.post(system, { kind: 'result', text });
}

export const preview_chars = 1500;

export class Mailbox {
	messages: Mail[];
	#next = 1;
	#history?: MailHistory;

	constructor(history?: MailHistory) {
		this.#history = history;
		this.messages = $state.raw(history?.load() ?? []);

		for (const mail of this.messages) {
			this.#next = Math.max(this.#next, Number(mail.id.slice(1)) + 1);

			for (const delivery of mail.deliveries)
				if (delivery.outcome === 'queued')
					delivery.outcome = 'unconfirmed';
		}
	}

	post(mail: Omit<Mail, 'id' | 'time' | 'deliveries'>): Mail {
		const posted: Mail = {
			...mail,
			deliveries: [],
			id: `m${this.#next++}`,
			time: Date.now(),
		};

		this.messages = [...this.messages, posted];

		return posted;
	}

	receipt(mail: Mail, recipient: string) {
		return (outcome: MailOutcome) => {
			const current = mail.deliveries.find(
				(d) => d.recipient === recipient,
			);

			if (current?.outcome === outcome) return;

			const delivery = current ?? { recipient, outcome };

			if (current) current.outcome = outcome;
			else mail.deliveries.push(delivery);
			this.messages = [...this.messages];
			this.#history?.save(mail, delivery);
		};
	}

	get(id: string) {
		return this.messages.find((mail) => mail.id === id.trim());
	}
}

function sender(mail: Mail) {
	if (mail.from === coordinator) return 'the coordinator';

	if (mail.from === system) return 'the system';

	return `agent ${JSON.stringify(mail.from)}`;
}

export function delivered_text(mail: Mail) {
	const cut = mail.text.length > preview_chars;

	const body = cut
		? `${mail.text.slice(0, preview_chars)}…\n[${preview_chars} of ${mail.text.length} characters. agent_read({ "id": "${mail.id}" }) returns the rest.]`
		: mail.text;

	return `${team_header(mail.id, mail.kind, sender(mail), mail.reply_to)}\n${body}`;
}

export function with_commands(text: string, mail: Mail) {
	return mail.commands?.length
		? `${text}\n\n[${commands_summary(mail.commands)} by the sender; the list is not included.]`
		: text;
}
