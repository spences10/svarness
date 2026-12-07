import type { ChatMessage, ImageAttachment } from './contracts';

// The user message that steering messages sent during a reply become.
export function steering_message(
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
