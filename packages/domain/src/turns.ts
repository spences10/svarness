import type { ImageAttachment } from './contracts.ts';

// One entry per user message, with what its replies changed and kept.
export type Turn = {
	// 0-based ordinal of the user message among user messages.
	index: number;
	user_text: string;
	user_images: ImageAttachment[];
	// Index of the user message in `messages`.
	at_message: number;
	changes_applied: number;
	files: string[];
};
