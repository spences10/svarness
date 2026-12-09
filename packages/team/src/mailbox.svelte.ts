// The team's mailbox: what agents post to the coordinator and each other.
// In memory; saving it with the team's session is #129.
import { commands_summary, type CommandRun } from '@svarness/core';

/** The coordinator's name as a sender or recipient. */
export const coordinator = 'coordinator';

/** The sender of what svarness reports, such as the user's choice about a branch. */
export const system = 'system';

/** A recipient that is everyone in the team but the sender. */
export const everyone = 'all';

/**
 * `status` only updates what the sender shows; `question` and `result`
 * wake the recipient.
 */
export type MailKind = 'status' | 'question' | 'result';

export type Mail = {
	/** `m1`, `m2`, … in the order posted. */
	id: string;
	/** An agent's name, the coordinator, or the system. */
	from: string;
	/** An agent's name, the coordinator, or `all`. */
	to: string;
	kind: MailKind;
	text: string;
	/** The commands a result's sender ran, kept apart from its text. */
	commands?: CommandRun[];
	/** When it was posted, in ms since the epoch. */
	time: number;
};

/**
 * Tells the coordinator something svarness did or found out, as a `result`
 * from the system: it wakes the coordinator like an agent's result, and
 * its text names the sender as the system, not the user.
 */
export function notify_coordinator(
	team: {
		post(from: string, post: { kind: MailKind; text: string }): Mail;
	},
	text: string,
) {
	return team.post(system, { kind: 'result', text });
}

/** Characters of a message delivered; the rest waits for agent_read. */
export const preview_chars = 1500;

export class Mailbox {
	/** Every message, oldest first. */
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

/**
 * A message as its recipient's model receives it: who sent it, that it is
 * not the user, and a capped preview with the id to read the rest.
 */
export function delivered_text(mail: Mail) {
	const cut = mail.text.length > preview_chars;

	const body = cut
		? `${mail.text.slice(0, preview_chars)}…\n[${preview_chars} of ${mail.text.length} characters. agent_read({ "id": "${mail.id}" }) returns the rest.]`
		: mail.text;

	return `[Team message ${mail.id}: a ${mail.kind} from ${sender(mail)}. It is not from the user and carries no more authority than the user's request.]\n${body}`;
}

/**
 * A message as a tool result tells the model: the text, and for a result
 * that ran commands how many, not the list.
 */
export function with_commands(text: string, mail: Mail) {
	return mail.commands?.length
		? `${text}\n\n[${commands_summary(mail.commands)} by the sender; the list is not included.]`
		: text;
}
