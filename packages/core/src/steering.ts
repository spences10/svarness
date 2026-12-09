import type { ChatMessage, ImageAttachment } from './contracts';

// The one user message that queued messages become, oldest first.
export function joined_message(
	taken: readonly {
		text: string;
		images: readonly ImageAttachment[];
	}[],
): ChatMessage {
	const images = taken.flatMap((t) => t.images);

	return {
		role: 'user',
		text: taken.map((t) => t.text).join('\n\n'),
		...(images.length && { images }),
	};
}

// The empty reply a user message starts, already thinking.
export const empty_reply = (): ChatMessage => ({
	role: 'assistant',
	text: '',
	thinking: { text: '', started_at: Date.now() },
});
