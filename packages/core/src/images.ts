// The limits and checks for image attachments, shared by the terminal's path
// attach and the browser twin's upload so both accept the same files.
import type { ImageAttachment } from './contracts';

export const max_attachment_bytes = 5 * 1024 * 1024;

export const IMAGE_MIMES = [
	'image/png',
	'image/jpeg',
	'image/gif',
	'image/webp',
] as const;

// The mime type the bytes really have, from their magic numbers.
export function image_mime(bytes: Uint8Array): string | undefined {
	const at = (i: number, ...values: number[]) =>
		values.every((v, k) => bytes[i + k] === v);

	if (at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))
		return 'image/png';

	if (at(0, 0xff, 0xd8, 0xff)) return 'image/jpeg';

	if (
		at(0, 0x47, 0x49, 0x46, 0x38) &&
		(bytes[4] === 0x37 || bytes[4] === 0x39) &&
		bytes[5] === 0x61
	)
		return 'image/gif';

	if (at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50))
		return 'image/webp';

	return undefined;
}

// Checks an uploaded image: a known type, base64 data within the size limit,
// and bytes that are the type claimed. Returns the attachment or the reason.
export function check_image(upload: {
	name: string;
	mime: string;
	data: string;
}):
	| { ok: true; image: ImageAttachment }
	| { ok: false; error: string } {
	const { name, mime, data } = upload;

	if (!(IMAGE_MIMES as readonly string[]).includes(mime))
		return { ok: false, error: `${name}: unsupported image type.` };

	if (data.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/u.test(data))
		return { ok: false, error: `${name}: data is not base64.` };

	// Reject on the encoded length before decoding anything large.
	if ((data.length / 4) * 3 > max_attachment_bytes + 2)
		return { ok: false, error: `${name}: image is too large.` };
	const bytes = Buffer.from(data, 'base64');

	if (!bytes.length)
		return { ok: false, error: `${name}: image is empty.` };

	if (bytes.length > max_attachment_bytes)
		return { ok: false, error: `${name}: image is too large.` };

	if (image_mime(bytes) !== mime)
		return { ok: false, error: `${name}: not a valid ${mime}.` };

	return {
		ok: true,
		image: { name, mime, data, bytes: bytes.length },
	};
}
