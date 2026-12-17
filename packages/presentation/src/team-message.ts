import {
	team_header_pattern,
	transcript_lines,
} from '@svarness/core';
import type { ChatMessage, MailKind } from '@svarness/domain';

const team_kind_titles = {
	result: 'Result',
	question: 'Question',
	status: 'Status',
	message: 'Message',
} satisfies Record<MailKind, string>;

export const peer_unread_text = (count: number) =>
	`${count} unread peer ${count === 1 ? 'message' : 'messages'}`;

export type TeamSender =
	| { kind: 'agent'; name: string }
	| { kind: 'system' }
	| { kind: 'coordinator' };

export type TeamMessage = {
	id: string;
	reply_to?: string;
	kind: MailKind;
	sender: TeamSender;
	body: string;
	changes: number;
};

const is_team_kind = (kind: string): kind is TeamMessage['kind'] =>
	Object.hasOwn(team_kind_titles, kind);

const report_marker_line =
	/^::(?:(?:command|change|view|widget|skill)\([^)\n]*\)|check)[ \t]*$/;

function sender_of(who: string, quoted?: string): TeamSender {
	if (who === 'the system') return { kind: 'system' };

	if (who === 'the coordinator') return { kind: 'coordinator' };

	try {
		return { kind: 'agent', name: String(JSON.parse(quoted ?? '')) };
	} catch {
		return { kind: 'agent', name: quoted ?? '' };
	}
}

export function parse_team_message(
	text: string,
): TeamMessage | undefined {
	const found = team_header_pattern.exec(text);

	if (!found || !is_team_kind(found[2])) return undefined;

	let changes = 0;
	const kept: string[] = [];

	for (const line of transcript_lines(text.slice(found[0].length))) {
		if (found[2] === 'result' && report_marker_line.test(line)) {
			if (line.startsWith('::change(')) changes++;
		} else if (line || kept.at(-1)) kept.push(line);
	}

	return {
		id: found[1],
		reply_to: found[5],
		kind: found[2],
		sender: sender_of(found[3], found[4]),
		body: kept.join('\n').trim(),
		changes,
	};
}

type UserPart = Pick<ChatMessage, 'text' | 'commands'> & {
	team?: TeamMessage;
};

export function user_message_parts({
	text,
	commands,
	delivery,
}: Pick<ChatMessage, 'text' | 'delivery' | 'commands'>): UserPart[] {
	const whole: UserPart = { text, commands };

	if (!delivery) {
		if (!text.includes('\n\n')) whole.team = parse_team_message(text);

		return [whole];
	}

	const parts: UserPart[] = [];
	let offset = 0;
	let command = 0;

	for (const { length, commands: count, team } of delivery) {
		if (parts.length) {
			if (!text.startsWith('\n\n', offset)) return [whole];
			offset += 2;
		}

		const body = text.slice(offset, offset + length);
		parts.push({
			text: body,
			team: team ? parse_team_message(body) : undefined,
			commands: commands?.slice(command, command + count),
		});
		offset += length;
		command += count;
	}

	return offset === text.length && command === (commands?.length ?? 0)
		? parts
		: [whole];
}

export function team_message_title(message: TeamMessage, max = 80) {
	const { sender, reply_to } = message;

	const question =
		message.kind === 'question' ? ` · ${message.id}` : '';

	const link =
		question + (reply_to ? ` · in reply to ${reply_to}` : '');

	if (sender.kind === 'agent')
		return `${team_kind_titles[message.kind]} from agent ${sender.name}${link}`;

	const who =
		(sender.kind === 'system'
			? 'From the system'
			: 'From the coordinator') + link;

	const first = message.body.split('\n', 1)[0].trim();

	if (!first) return who;

	return `${who}: ${first.length > max ? `${first.slice(0, max - 1)}…` : first}`;
}

export function team_message_changes({ changes }: TeamMessage) {
	if (!changes) return '';

	return `${changes} ${changes === 1 ? 'change' : 'changes'}`;
}
