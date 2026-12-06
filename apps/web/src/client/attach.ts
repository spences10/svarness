// Image attachments in the composer: check a file, read it as base64, and
// keep the `[Image #n]` chips in the draft in step with the images held.
// The server checks everything again; these checks only save a round trip.
import { max_images, type UploadImage } from '../wire';

// The same limits as the terminal's path attach (packages/core/src/images.ts).
export const max_attachment_bytes = 5 * 1024 * 1024;

export const image_mimes = [
	'image/png',
	'image/jpeg',
	'image/gif',
	'image/webp',
];

export const accept_types = image_mimes.join(',');

export const rejected_message =
	'Only PNG, JPEG, GIF or WebP images up to 5 MB can be attached.';

export type Held = UploadImage & {
	// The chip in the draft, e.g. `[Image #1]`.
	token: string;
	// A data: URL for the thumbnail in the composer.
	url: string;
};

export const chip_token = (n: number) => `[Image #${n}]`;

export const is_image_file = (file: File) =>
	image_mimes.includes(file.type);

// The reason a file cannot be attached, or undefined if it can.
export function reject_reason(file: File, held: number) {
	if (!is_image_file(file))
		return `${file.name || 'File'}: ${rejected_message}`;

	if (!file.size || file.size > max_attachment_bytes)
		return `${file.name || 'File'}: ${rejected_message}`;

	if (held >= max_images)
		return `At most ${max_images} images per message.`;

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

// The images whose chip is still in `text`, in the order they appear, with
// the chips renumbered from 1.
export function finalize(
	text: string,
	held: readonly Held[],
): { text: string; images: UploadImage[] } {
	const kept = held
		.filter((h) => text.includes(h.token))
		.sort((a, b) => text.indexOf(a.token) - text.indexOf(b.token));

	const renamed = new Map(
		kept.map((h, i) => [h.token, chip_token(i + 1)]),
	);

	return {
		text: text.replace(
			/\[Image #\d+\]/gu,
			(t) => renamed.get(t) ?? t,
		),
		images: kept.map(({ name, mime, data }) => ({
			name,
			mime,
			data,
		})),
	};
}
