import type {
	ChatMessage,
	CommandRun,
	ImageAttachment,
} from './contracts.ts';

// A user message, its images and a teammate's commands copied.
export function new_user(
	text: string,
	images: readonly ImageAttachment[] = [],
	commands: readonly CommandRun[] = [],
): ChatMessage {
	return {
		role: 'user',
		text,
		...(images.length && { images: images.map((i) => ({ ...i })) }),
		...(commands.length && {
			commands: commands.map((c) => ({ ...c })),
		}),
	};
}

// The one user message that queued messages become, oldest first.
export const joined_message = (
	taken: readonly {
		text: string;
		images: readonly ImageAttachment[];
		commands?: readonly CommandRun[];
	}[],
) =>
	new_user(
		taken.map((t) => t.text).join('\n\n'),
		taken.flatMap((t) => t.images),
		taken.flatMap((t) => t.commands ?? []),
	);

// The empty reply a user message starts, already thinking.
export const empty_reply = (): ChatMessage => ({
	role: 'assistant',
	text: '',
	thinking: { text: '', started_at: Date.now() },
});
