// The mailbox writes the header. Only the queue knows where each item ends.
import {
	team_header_pattern,
	type ChatMessage,
	type CommandRun,
} from '@svarness/core';
import {
	team_changes_text,
	team_from_agent_text,
	team_from_coordinator_text,
	team_from_system_text,
	team_kind_titles,
} from './wording/team-message.ts';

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

	for (const line of text.slice(found[0].length).split('\n')) {
		if (found[2] !== 'result' || !report_marker_line.test(line)) {
			kept.push(line);
			continue;
		}

		if (line.startsWith('::change(')) changes++;
	}

	return {
		id: found[1],
		// SAFETY: the header pattern admits only these three words.
		kind: found[2] as TeamMessage['kind'],
		sender: sender_of(found[3], found[4]),
		body: kept
			.join('\n')
			.replace(/\n{3,}/g, '\n\n')
			.trim(),
		changes,
	};
}

type UserPart = {
	text: string;
	team?: TeamMessage;
	commands?: readonly CommandRun[];
};

/** Slice by queue boundaries, never by another header in untrusted text. */
export function user_message_parts({
	text,
	commands,
	delivery,
}: Pick<ChatMessage, 'text' | 'delivery' | 'commands'>): UserPart[] {
	const plain = [{ text, commands }];

	if (!delivery) {
		// Before stripping markers: even a marker-only report may be
		// followed by a separate user message in old sessions.
		if (text.includes('\n\n')) return plain;

		return [{ text, team: parse_team_message(text), commands }];
	}

	let offset = 0;
	let command = 0;
	const parts: UserPart[] = [];

	for (const part of delivery) {
		if (offset) {
			if (!text.startsWith('\n\n', offset)) return plain;
			offset += 2;
		}

		const body = text.slice(offset, offset + part.length);
		parts.push({
			text: body,
			team: part.team ? parse_team_message(body) : undefined,
			commands: commands?.slice(command, command + part.commands),
		});
		offset += part.length;
		command += part.commands;
	}

	return offset === text.length && command === (commands?.length ?? 0)
		? parts
		: plain;
}

/** The row's words: who sent it and what kind; a system note adds its first line. */
export function team_message_title(message: TeamMessage, max = 80) {
	const { sender } = message;

	if (sender.kind === 'agent')
		return team_from_agent_text(
			team_kind_titles[message.kind],
			sender.name,
		);

	const who =
		sender.kind === 'system'
			? team_from_system_text
			: team_from_coordinator_text;

	const first = message.body.split('\n', 1)[0].trim();

	if (!first) return who;

	return `${who}: ${first.length > max ? `${first.slice(0, max - 1)}…` : first}`;
}

/** What follows the title in the closed row: the changes the result made. */
export const team_message_changes = (message: TeamMessage) =>
	message.changes ? team_changes_text(message.changes) : '';
