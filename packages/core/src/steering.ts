import type { ChatMessage, UserInput } from './contracts.ts';
import { team_header_pattern } from './team-header.ts';

// The model gets one message. Only the queue knows which pieces came from
// the mailbox: a pasted header or a header in a report is just text.
export function joined_message(
	taken: readonly UserInput[],
): ChatMessage {
	const texts = taken.map((t) => t.text.trim());
	const text = texts.join('\n\n');
	const images = taken.flatMap((t) => t.images ?? []);
	const commands = taken.flatMap((t) => t.commands ?? []);
	const user: ChatMessage = { role: 'user', text };

	if (images.length) user.images = images.map((i) => ({ ...i }));

	if (commands.length)
		user.commands = commands.map((c) => ({ ...c }));

	// Distinguish a typed header from a pre-boundary saved report, too.
	if (taken.some((t) => t.team) || team_header_pattern.test(text))
		user.delivery = taken.map((t, i) => ({
			length: texts[i].length,
			commands: t.commands?.length ?? 0,
			team: !!t.team,
		}));

	return user;
}

// The empty reply a user message starts, already thinking.
export const empty_reply = (): ChatMessage => ({
	role: 'assistant',
	text: '',
	thinking: { text: '', started_at: Date.now() },
});
