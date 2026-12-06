// Image attachments for the composer: find image paths in a draft, check the
// files and swap each path for a `[Image #N]` chip.
import type { ImageAttachment } from '@svarness/core';
import { open, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, isAbsolute, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024;

export type Attachment = ImageAttachment & {
	// The chip token in the draft, e.g. `[Image #1]`.
	token: string;
	path: string;
};

export type PathMatch = {
	start: number;
	end: number;
	path: string;
	// The mime type the extension promises; the bytes must agree.
	mime: string;
};

const extension_mime: Record<string, string> = {
	png: 'image/png',
	jpg: 'image/jpeg',
	jpeg: 'image/jpeg',
	gif: 'image/gif',
	webp: 'image/webp',
};

// A quoted string, or a run of characters where `\ ` escapes a space.
const CANDIDATE = /'([^'\n]+)'|"([^"\n]+)"|((?:\\.|[^\s'"\\])+)/gu;

export function chip_token(n: number) {
	return `[Image #${n}]`;
}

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

function expand(raw: string, cwd: string) {
	let path = raw;
	if (/^file:\/\//i.test(path)) {
		try {
			return fileURLToPath(path);
		} catch {
			return undefined;
		}
	}
	if (path === '~' || path.startsWith('~/'))
		path = homedir() + path.slice(1);
	return isAbsolute(path) ? path : resolve(cwd, path);
}

// Paths in `text` that end in an image extension: absolute, `~/`, relative to
// `cwd`, quoted, with escaped spaces, or `file://` URLs. Whether the files
// exist is for `load_image` to say.
export function find_image_paths(
	text: string,
	cwd: string,
): PathMatch[] {
	const found: PathMatch[] = [];
	const pattern = new RegExp(CANDIDATE);
	for (let m = pattern.exec(text); m; m = pattern.exec(text)) {
		const quoted = m[1] ?? m[2];
		const raw = quoted ?? m[3].replace(/\\(.)/gu, '$1');
		const ext = /\.([a-z]+)$/iu.exec(raw)?.[1].toLowerCase();
		const mime = ext && extension_mime[ext];
		const path = mime ? expand(raw, cwd) : undefined;
		if (!mime || !path) {
			// An apostrophe in prose must not swallow a path after it.
			if (quoted !== undefined) pattern.lastIndex = m.index + 1;
			continue;
		}
		found.push({
			start: m.index,
			end: m.index + m[0].length,
			path,
			mime,
		});
	}
	return found;
}

// Reads the image, or says why not (missing, not a regular file, too big, or
// bytes that are not the type the extension claims) with undefined.
export async function load_image(
	path: string,
	mime: string,
): Promise<Omit<Attachment, 'token'> | undefined> {
	try {
		const info = await stat(path);
		if (
			!info.isFile() ||
			info.size > MAX_ATTACHMENT_BYTES ||
			!info.size
		)
			return undefined;
		const file = await open(path, 'r');
		let bytes: Uint8Array;
		try {
			// Read one byte past the limit in case the file grew since stat.
			const buffer = Buffer.alloc(MAX_ATTACHMENT_BYTES + 1);
			const { bytesRead } = await file.read(
				buffer,
				0,
				buffer.length,
				0,
			);
			bytes = buffer.subarray(0, bytesRead);
		} finally {
			await file.close();
		}
		if (bytes.length > MAX_ATTACHMENT_BYTES) return undefined;
		if (image_mime(bytes) !== mime) return undefined;
		return {
			name: basename(path),
			path,
			mime,
			bytes: bytes.length,
			data: Buffer.from(bytes).toString('base64'),
		};
	} catch {
		return undefined;
	}
}

// Replaces each image path in `text` that names a valid image with a chip,
// numbering from `first`. Paths that are not usable images stay as typed.
export async function attach_images(
	text: string,
	cwd: string,
	first: number,
): Promise<{ text: string; attachments: Attachment[] }> {
	const matches = find_image_paths(text, cwd);
	const loaded = await Promise.all(
		matches.map((m) => load_image(m.path, m.mime)),
	);
	const attachments: Attachment[] = [];
	let out = '';
	let from = 0;
	matches.forEach((match, i) => {
		const image = loaded[i];
		if (!image) return;
		const token = chip_token(first + attachments.length);
		attachments.push({ ...image, token });
		out += text.slice(from, match.start) + token;
		from = match.end;
	});
	return { text: out + text.slice(from), attachments };
}

// Attachments for the images of a rewound message. Their chips in its text
// are already numbered `[Image #1]`... in order. Images that were too large to
// keep have no data to resend and are left out.
export function restore_attachments(
	images: readonly ImageAttachment[],
): Attachment[] {
	return images.flatMap((image, i) =>
		image.omitted
			? []
			: [{ ...image, token: chip_token(i + 1), path: '' }],
	);
}

export function format_size(bytes: number) {
	return bytes >= 1024 * 1024
		? (bytes / 1024 / 1024).toFixed(1) + ' MB'
		: Math.max(1, Math.round(bytes / 1024)) + ' KB';
}

export function chip_line(
	a: Pick<Attachment, 'token' | 'name' | 'bytes'>,
) {
	return `${a.token} ${a.name} · ${format_size(a.bytes)}`;
}

// Removes the chip token that ends right before `caret`, if there is one.
export function remove_chip_before(text: string, caret: number) {
	const before = text.slice(0, caret);
	const m = /\[Image #\d+\]$/u.exec(before);
	if (!m) return undefined;
	return {
		text: before.slice(0, m.index) + text.slice(caret),
		caret: m.index,
		token: m[0],
	};
}

// The attachments whose chip is still in `text`, in the order they appear,
// with the chips renumbered from 1 so the message reads `[Image #1]`, `[Image #2]`.
export function finalize(
	text: string,
	attachments: readonly Attachment[],
): { text: string; images: ImageAttachment[] } {
	const kept = attachments
		.filter((a) => text.includes(a.token))
		.sort((a, b) => text.indexOf(a.token) - text.indexOf(b.token));
	const renamed = new Map(
		kept.map((a, i) => [a.token, chip_token(i + 1)]),
	);
	return {
		text: text.replace(
			/\[Image #\d+\]/gu,
			(t) => renamed.get(t) ?? t,
		),
		images: kept.map(({ name, mime, data, bytes }) => ({
			name,
			mime,
			data,
			bytes,
		})),
	};
}

// Width and height from the file header, or undefined if it cannot be read.
export function image_dimensions(
	bytes: Uint8Array,
): { width: number; height: number } | undefined {
	const view = new DataView(
		bytes.buffer,
		bytes.byteOffset,
		bytes.byteLength,
	);
	const mime = image_mime(bytes);
	try {
		if (mime === 'image/png')
			return {
				width: view.getUint32(16),
				height: view.getUint32(20),
			};
		if (mime === 'image/gif')
			return {
				width: view.getUint16(6, true),
				height: view.getUint16(8, true),
			};
		if (mime === 'image/jpeg') {
			let i = 2;
			while (i + 9 < bytes.length) {
				if (bytes[i] !== 0xff) return undefined;
				const marker = bytes[i + 1];
				// Start-of-frame markers, except DHT, JPG and DAC.
				if (
					marker >= 0xc0 &&
					marker <= 0xcf &&
					![0xc4, 0xc8, 0xcc].includes(marker)
				)
					return {
						height: view.getUint16(i + 5),
						width: view.getUint16(i + 7),
					};
				i += 2 + view.getUint16(i + 2);
			}
			return undefined;
		}
		if (mime === 'image/webp') {
			const kind = String.fromCharCode(...bytes.subarray(12, 16));
			if (kind === 'VP8X')
				return {
					width: 1 + (view.getUint32(24, true) & 0xffffff),
					height: 1 + (view.getUint32(27, true) & 0xffffff),
				};
			if (kind === 'VP8 ')
				return {
					width: view.getUint16(26, true) & 0x3fff,
					height: view.getUint16(28, true) & 0x3fff,
				};
			if (kind === 'VP8L') {
				const bits = view.getUint32(21, true);
				return {
					width: (bits & 0x3fff) + 1,
					height: ((bits >> 14) & 0x3fff) + 1,
				};
			}
		}
	} catch {
		return undefined;
	}
	return undefined;
}
