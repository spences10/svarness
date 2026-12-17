import { commands_summary, team_header } from '@svarness/core';
import { coordinator, type Mail } from '@svarness/domain';

export const system = 'system';
export const preview_chars = 1500;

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
