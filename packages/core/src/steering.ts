import type { ChatMessage, UserInput } from './contracts.ts';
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

// The empty reply a user message starts, already thinking.
export const empty_reply = (): ChatMessage => ({
	role: 'assistant',
	text: '',
	thinking: { text: '', started_at: Date.now() },
});
