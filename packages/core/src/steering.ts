import type {
	ChatMessage,
	ImageAttachment,
	UserInput,
} from './contracts.ts';
import { chip_token, replace_chip_tokens } from './image-limits.ts';
import { team_header_pattern } from './team-header.ts';

// The model gets one message. Only the queue knows which pieces came from
// the mailbox: a pasted header or a header in a report is just text.
export function joined_message(
	taken: readonly UserInput[],
): ChatMessage {
	const images: ImageAttachment[] = [];

	const texts = taken.map(({ text, images: local = [] }) => {
		// Each draft starts at #1. Shift only its own chips into the joined list.
		const offset = images.length;

		for (const image of local) images.push({ ...image });

		if (!offset || !local.length) return text.trim();
		const tokens = local.map((_, i) => chip_token(i + 1));

		return replace_chip_tokens(text.trim(), tokens, offset);
	});

	const text = texts.join('\n\n');
	const commands = taken.flatMap((item) => item.commands ?? []);
	const user: ChatMessage = { role: 'user', text };

	if (images.length) user.images = images;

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
// advances to a new one. No provider data goes into the transcript.
export function record_round(
	reply: ChatMessage,
	round: readonly unknown[],
) {
	reply.tool_context ??= { messages: [], text_end: 0 };
	reply.tool_context.messages.push(...round);
	reply.tool_context.text_end = reply.text.length;
}

// A failed request can return the draft for retry only if nothing ran.
export const untouched = (reply: ChatMessage) =>
	!reply.text &&
	!reply.tool_context &&
	!reply.changes?.length &&
	!reply.commands?.length &&
	!reply.views?.length;

// The empty reply a user message starts, already thinking.
export const empty_reply = (): ChatMessage => ({
	role: 'assistant',
	text: '',
	thinking: { text: '', started_at: Date.now() },
});
