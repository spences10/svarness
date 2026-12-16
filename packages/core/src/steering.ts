import type { ChatMessage, UserInput } from '@svarness/domain';
import { skill_marker } from './markers.ts';
import { team_header_pattern } from './team-header.ts';

// The model gets one message. Only the queue knows which pieces came from
// the mailbox: a pasted header or a header in a report is just text.
export function joined_message(
	taken: readonly UserInput[],
): ChatMessage {
	const texts = taken.map(({ text }) => text.trim());
	const text = texts.join('\n\n');
	const images = taken.flatMap((item) => item.images ?? []);
	const commands = taken.flatMap((item) => item.commands ?? []);
	const user: ChatMessage = { role: 'user', text };

	// A slash command is delivered on its own, never joined with the queue.
	if (taken.length === 1 && taken[0].skill)
		user.skill = taken[0].skill;

	if (images.length) user.images = images.map((i) => ({ ...i }));

	if (commands.length)
		user.commands = commands.map((c) => ({ ...c }));

	// Mark pasted headers as plain so they can't look like old saved reports.
	const has_mail = taken.some((item) => item.team);

	if (has_mail || team_header_pattern.test(text))
		user.delivery = taken.map((item, i) => ({
			length: texts[i].length,
			commands: item.commands?.length ?? 0,
			team: item.team ?? false,
		}));

	return user;
}

// Attach a complete round to the reply it belongs to before steering
// advances to a new one.
export function record_round(
	reply: ChatMessage,
	round: readonly unknown[],
) {
	reply.tool_context ??= { messages: [], text_end: 0 };
	reply.tool_context.messages.push(...round);
	reply.tool_context.text_end = reply.text.length;
}

const initial_text = (user: ChatMessage) =>
	user.skill ? skill_marker(user.skill.name) : '';

// A failed request can return the draft for retry only if nothing ran.
export const untouched = (reply: ChatMessage, user: ChatMessage) =>
	reply.text === initial_text(user) &&
	!reply.tool_context &&
	!reply.reads?.length &&
	!reply.changes?.length &&
	!reply.commands?.length &&
	!reply.views?.length;

// The empty reply a user message starts, already thinking.
export const empty_reply = (user: ChatMessage): ChatMessage => ({
	role: 'assistant',
	text: initial_text(user),
	thinking: { text: '', started_at: Date.now() },
});
