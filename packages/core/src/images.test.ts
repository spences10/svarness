import { expect, test } from 'vite-plus/test';
import { max_attachment_bytes } from './image-limits.ts';
import { check_image } from './images.ts';

const png_bytes = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

const png = (extra = 0) =>
	Buffer.concat([Buffer.from(png_bytes), Buffer.alloc(extra, 1)]);

const b64 = (bytes: Buffer) => bytes.toString('base64');

test('accepts an image whose bytes match its type', () => {
	const result = check_image({
		name: 'a.png',
		mime: 'image/png',
		data: b64(png(10)),
	});

	expect(result).toEqual({
		ok: true,
		image: {
			name: 'a.png',
			mime: 'image/png',
			data: b64(png(10)),
			bytes: 18,
		},
	});
});

test('rejects wrong types, bad base64, empty, mismatched and oversized data', () => {
	const ok = (mime: string, data: string) =>
		check_image({ name: 'x', mime, data }).ok;

	expect(ok('image/svg+xml', b64(png()))).toBe(false);
	expect(ok('image/png', 'not base64!')).toBe(false);
	expect(ok('image/png', '')).toBe(false);
	expect(ok('image/jpeg', b64(png()))).toBe(false);
	expect(ok('image/png', b64(png(max_attachment_bytes)))).toBe(false);
	expect(ok('image/png', b64(png(max_attachment_bytes - 8)))).toBe(
		true,
	);
});
