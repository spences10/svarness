import type { Context, ImageContent } from '@earendil-works/pi-ai';
import { expect, test } from 'vite-plus/test';
import { deflateSync } from 'node:zlib';
import {
	blocked_note,
	with_resized_images,
	without_images,
} from './images.ts';

const crc_table = Array.from({ length: 256 }, (_, n) => {
	let c = n;

	for (let k = 0; k < 8; k++)
		c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;

	return c >>> 0;
});

function crc(bytes: Buffer) {
	let c = 0xffffffff;

	for (const b of bytes) c = crc_table[(c ^ b) & 0xff] ^ (c >>> 8);

	return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer) {
	const body = Buffer.concat([Buffer.from(type), data]);
	const length = Buffer.alloc(4);
	const sum = Buffer.alloc(4);

	length.writeUInt32BE(data.length);
	sum.writeUInt32BE(crc(body));

	return Buffer.concat([length, body, sum]);
}

// A solid grey PNG of the given size, as base64.
function png(width: number, height: number): string {
	const header = Buffer.alloc(13);

	header.writeUInt32BE(width, 0);
	header.writeUInt32BE(height, 4);
	header[8] = 8; // bit depth
	header[9] = 0; // greyscale

	const row = Buffer.concat([
		Buffer.from([0]),
		Buffer.alloc(width, 128),
	]);

	const raw = Buffer.concat(
		Array.from({ length: height }, () => row),
	);

	return Buffer.concat([
		Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
		chunk('IHDR', header),
		chunk('IDAT', deflateSync(raw)),
		chunk('IEND', Buffer.alloc(0)),
	]).toString('base64');
}

const context = (...images: ImageContent[]): Context => ({
	messages: [
		{
			role: 'user',
			content: [{ type: 'text', text: 'look' }, ...images],
			timestamp: 0,
		},
		{ role: 'user', content: 'plain', timestamp: 0 },
	],
});

// The first image of the first message.
function first_image({ messages }: Context): ImageContent {
	const [message] = messages;

	if (message.role !== 'user' || !Array.isArray(message.content))
		throw new Error('Expected parts.');

	const part = message.content.find((c) => c.type === 'image');

	if (!part) throw new Error('Expected an image.');

	return part;
}

const dimensions = (data: string) => {
	const bytes = Buffer.from(data, 'base64');

	return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
};

test('without_images replaces each image with a note and keeps the text', () => {
	const image = {
		type: 'image',
		data: 'A',
		mimeType: 'image/png',
	} as const;

	const out = without_images(context(image, image));

	expect(out.messages[0].content).toEqual([
		{ type: 'text', text: 'look' },
		{ type: 'text', text: blocked_note },
		{ type: 'text', text: blocked_note },
	]);
	expect(out.messages[1].content).toBe('plain');
});

test('with_resized_images fits a large image to 2000 pixels and resizes it once', async () => {
	const big: ImageContent = {
		type: 'image',
		data: png(3000, 1000),
		mimeType: 'image/png',
	};

	const cache = new Map();
	const out = await with_resized_images(context(big), cache);
	const part = first_image(out);

	expect(dimensions(part.data)).toEqual([2000, 667]);

	await with_resized_images(context(big), cache);
	expect(cache.size).toBe(1);
});

test('with_resized_images leaves a small image as it is', async () => {
	const small: ImageContent = {
		type: 'image',
		data: png(40, 30),
		mimeType: 'image/png',
	};

	const out = await with_resized_images(context(small), new Map());

	expect(first_image(out).data).toBe(small.data);
});
