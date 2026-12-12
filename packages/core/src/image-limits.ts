// Image limits and the `[Image #n]` chips in a draft. No runtime built-ins, so
// the browser twin imports this module as @svarness/core/image-limits.

import type { ImageAttachment } from './contracts.ts';

// Only the image itself travels between composers. The server measures it.
export type ImageUpload = Pick<
	ImageAttachment,
	'name' | 'mime' | 'data'
>;

export const image_upload = ({
	name,
	mime,
	data,
}: ImageUpload): ImageUpload => ({ name, mime, data });

export const max_attachment_bytes = 5 * 1024 * 1024;

// Most images one message carries.
export const max_images = 4;

export const image_mimes = [
	'image/png',
	'image/jpeg',
	'image/gif',
	'image/webp',
] as const;

export const image_too_many = `At most ${max_images} images per message.`;

// 5 MB: the size limit as people read it.
export const max_attachment_label = `${max_attachment_bytes / 1024 / 1024} MB`;

export const chip_token = (n: number) => `[Image #${n}]`;

// A chip in text, and the same anchored to its end.
export const chip_pattern = /\[Image #\d+\]/gu;
export const chip_at_end = /\[Image #\d+\]$/u;

// A transcript or demo line for the nth (from 0) image of a message.
export const chip_label = (index: number, name: string) =>
	`${chip_token(index + 1)} ${name}`;

export type RenumberedChips<T> = { text: string; kept: T[] };

// The items whose chip is still in `text`, in the order they appear, with the
// chips renumbered from 1 so the message reads `[Image #1]`, `[Image #2]`.
export function renumber_chips<T extends { token: string }>(
	text: string,
	items: readonly T[],
): RenumberedChips<T> {
	const kept = items
		.filter((item) => text.includes(item.token))
		.sort((a, b) => text.indexOf(a.token) - text.indexOf(b.token));

	const tokens = kept.map((item) => item.token);

	return { text: replace_chip_tokens(text, tokens), kept };
}

// Number the given tokens in attachment order, after any earlier images.
export function replace_chip_tokens(
	text: string,
	tokens: readonly string[],
	offset = 0,
) {
	const renamed = new Map(
		tokens.map((token, i) => [token, chip_token(offset + i + 1)]),
	);

	return text.replace(chip_pattern, (t) => renamed.get(t) ?? t);
}
