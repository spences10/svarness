import type { ImageAttachment } from './contracts.ts';

export type Turn = {
	index: number;
	user_text: string;
	user_images: ImageAttachment[];
	at_message: number;
	changes_applied: number;
	files: string[];
};
