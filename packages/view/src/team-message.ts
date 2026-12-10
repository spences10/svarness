// A team message as the conversation shows it. What an agent, the system or
// the coordinator posts reaches a model as a user message that starts with a
// header (`delivered_text` in packages/team). The message carries no field
// for it, so the drawing recognises it here, by that header alone: the model
// still receives the text unchanged.
import { team_header_pattern } from '@svarness/core';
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
		if (!report_marker_line.test(line)) {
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
