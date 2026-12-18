import { commands_summary, team_header } from '@svarness/core';
import { coordinator, type Mail } from '@svarness/domain';

export const system = 'system';

function sender(mail: Mail) {
	if (mail.from === coordinator) return 'the coordinator';

	if (mail.from === system) return 'the system';

	return `agent ${JSON.stringify(mail.from)}`;
}

export function delivered_text(mail: Mail) {
	return `${team_header(mail.id, mail.kind, sender(mail), mail.reply_to)}\n${mail.text}`;
}

export function with_commands(text: string, mail: Mail) {
	return mail.commands?.length
		? `${text}\n\n[${commands_summary(mail.commands)} by the sender; the list is not included.]`
		: text;
}
