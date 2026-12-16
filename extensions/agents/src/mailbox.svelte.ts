import { commands_summary, team_header } from '@svarness/core';
import type { CommandRun, MailKind } from '@svarness/domain';

export type { MailKind } from '@svarness/domain';

export const coordinator = 'coordinator';

export const system = 'system';

export const everyone = 'all';

export type Mail = {
	id: string;
	from: string;
	to: string;
	kind: MailKind;
	text: string;
	commands?: CommandRun[];
	time: number;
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
	messages = $state.raw<Mail[]>([]);
	#next = 1;

	post(mail: Omit<Mail, 'id' | 'time'>): Mail {
		const posted = {
			...mail,
			id: `m${this.#next++}`,
			time: Date.now(),
		};

		this.messages = [...this.messages, posted];

		return posted;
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

	return `${team_header(mail.id, mail.kind, sender(mail))}\n${body}`;
}

export function with_commands(text: string, mail: Mail) {
	return mail.commands?.length
		? `${text}\n\n[${commands_summary(mail.commands)} by the sender; the list is not included.]`
		: text;
}
