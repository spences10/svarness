// The mailbox writes the header. Only the queue knows where each item ends.
import {
	team_header_pattern,
	transcript_lines,
} from '@svarness/core';
import type { ChatMessage } from '@svarness/domain';

const team_kind_titles = {
	result: 'Result',
	question: 'Question',
	status: 'Status',
} as const;

export const peer_unread_text = (count: number) =>
	`${count} unread peer ${count === 1 ? 'message' : 'messages'}`;

export type TeamSender =
	| { kind: 'agent'; name: string }
	| { kind: 'system' }
	| { kind: 'coordinator' };

export type TeamMessage = {
	id: string;
	kind: keyof typeof team_kind_titles;
	sender: TeamSender;
	// The text after the header, without the command and change markers.
	body: string;
	// Changes a result made, counted from their markers.
	changes: number;
};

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

/** The parts of a delivered team message, or nothing for any other text. */
export function parse_team_message(
	text: string,
): TeamMessage | undefined {
	const found = team_header_pattern.exec(text);

	if (!found) return undefined;

	let changes = 0;
	const kept: string[] = [];

	for (const line of transcript_lines(text.slice(found[0].length))) {
		if (found[2] === 'result' && report_marker_line.test(line)) {
			if (line.startsWith('::change(')) changes++;
		} else if (line || kept.at(-1)) kept.push(line);
	}

	return {
		id: found[1],
		// SAFETY: the header pattern admits only these three words.
		kind: found[2] as TeamMessage['kind'],
		sender: sender_of(found[3], found[4]),
		body: kept.join('\n').trim(),
		changes,
	};
}

type UserPart = Pick<ChatMessage, 'text' | 'commands'> & {
	team?: TeamMessage;
};

/** Slice by queue boundaries, never by another header in untrusted text. */
export function user_message_parts({
	text,
	commands,
	delivery,
}: Pick<ChatMessage, 'text' | 'delivery' | 'commands'>): UserPart[] {
	const whole: UserPart = { text, commands };

	if (!delivery) {
		// In old sessions a blank line could start a separate user message.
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

/** The row's words: who sent it and what kind; a system note adds its first line. */
export function team_message_title(message: TeamMessage, max = 80) {
	const { sender } = message;

	if (sender.kind === 'agent')
		return `${team_kind_titles[message.kind]} from agent ${sender.name}`;

	const who =
		sender.kind === 'system'
			? 'From the system'
			: 'From the coordinator';

	const first = message.body.split('\n', 1)[0].trim();

	if (!first) return who;

	return `${who}: ${first.length > max ? `${first.slice(0, max - 1)}…` : first}`;
}

/** What follows the title in the closed row: the changes the result made. */
export function team_message_changes({ changes }: TeamMessage) {
	if (!changes) return '';

	return `${changes} ${changes === 1 ? 'change' : 'changes'}`;
}
