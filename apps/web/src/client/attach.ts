// Image attachments in the composer: check a file, read it as base64, and
// keep the `[Image #n]` chips in the draft in step with the images held.
// The server checks everything again; these checks only save a round trip.
import {
	image_mimes,
	image_too_many,
	max_attachment_bytes,
	max_attachment_label,
	max_images,
	renumber_chips,
} from '@svarness/core/image-limits';
import type { UploadImage } from '../wire/index.ts';

export const rejected_message = `Only PNG, JPEG, GIF or WebP images up to ${max_attachment_label} can be attached.`;

export type Held = UploadImage & {
	// The chip in the draft, e.g. `[Image #1]`.
	token: string;
	// A data: URL for the thumbnail in the composer.
	url: string;
};

export const is_image_file = (file: File) =>
	(image_mimes as readonly string[]).includes(file.type);

// The reason a file cannot be attached, or undefined if it can.
export function reject_reason(file: File, held: number) {
	if (!is_image_file(file))
		return `${file.name || 'File'}: ${rejected_message}`;

	if (!file.size || file.size > max_attachment_bytes)
		return `${file.name || 'File'}: ${rejected_message}`;

	if (held >= max_images) return image_too_many;

	return undefined;
}

export function read_image(
	file: File,
): Promise<UploadImage & { url: string }> {
	return new Promise((resolve, reject) => {
		const reader = new FileReader();
		reader.onerror = () => reject(new Error('Could not read file.'));
		reader.onload = () => {
			const url = reader.result as string;
			resolve({
				name: file.name || 'image',
				mime: file.type,
				data: url.slice(url.indexOf(',') + 1),
				url,
			});
		};

		reader.readAsDataURL(file);
	});
}

// A dropped or pasted file as an image to attach, or why it cannot be one.
// `stop` says no later file can be attached either (the limit is reached).
export async function attachable(
	file: File,
	held: number,
): Promise<
	| { image: UploadImage & { url: string } }
	| { error: string; stop: boolean }
> {
	const error = reject_reason(file, held);

	if (error) return { error, stop: is_image_file(file) };

	try {
		return { image: await read_image(file) };
	} catch {
		return { error: `${file.name}: could not be read.`, stop: false };
	}
}

// The images whose chip is still in `text`, in the order they appear, with
// the chips renumbered from 1.
export function finalize(
	text: string,
	held: readonly Held[],
): { text: string; images: UploadImage[] } {
	const { text: renumbered, kept } = renumber_chips(text, held);

	return {
		text: renumbered,
		images: kept.map(({ name, mime, data }) => ({
			name,
			mime,
			data,
		})),
	};
}
