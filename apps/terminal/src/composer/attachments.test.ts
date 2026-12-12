import {
	attach_images,
	chip_line,
	finalize,
	find_image_paths,
	image_dimensions,
	load_image,
	remove_chip_before,
} from '@svarness/app/composer/attachments';
import { image_mime, max_attachment_bytes } from '@svarness/core';
import {
	mkdirSync,
	mkdtempSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect, test } from 'vite-plus/test';
import { png } from '../test/image.ts';

function sandbox() {
	const dir = mkdtempSync(join(tmpdir(), 'svarness-img-'));

	return {
		dir,
		done: () => rmSync(dir, { recursive: true, force: true }),
	};
}

test('finds absolute, relative, home, quoted, escaped and file:// image paths', () => {
	const cwd = '/work';

	const paths = (text: string) =>
		find_image_paths(text, cwd).map((m) => m.path);

	expect(paths('look /tmp/Spectacle.x/Shot_1.png please')).toEqual([
		'/tmp/Spectacle.x/Shot_1.png',
	]);
	expect(paths('see shots/a.JPG')).toEqual(['/work/shots/a.JPG']);
	expect(paths('~/pics/a.webp')).toEqual([
		homedir() + '/pics/a.webp',
	]);
	expect(
		paths('\'/tmp/with space/a b.gif\' and "/x y/z.jpeg"'),
	).toEqual(['/tmp/with space/a b.gif', '/x y/z.jpeg']);
	expect(paths('/tmp/with\\ space/a\\ b.png')).toEqual([
		'/tmp/with space/a b.png',
	]);
	expect(paths('file:///tmp/a%20b.png')).toEqual(['/tmp/a b.png']);
	expect(paths('notes.txt /tmp/readme.md /tmp/a.pngx')).toEqual([]);
	// An apostrophe in prose does not hide a path after it.
	expect(paths("it's here: /tmp/a.png isn't it")).toEqual([
		'/tmp/a.png',
	]);
});

test('match offsets cover the whole path including quotes', () => {
	const text = 'x "/a b/c.png" y';
	const [m] = find_image_paths(text, '/');
	expect(text.slice(m.start, m.end)).toBe('"/a b/c.png"');
});

test('magic bytes decide the type', () => {
	expect(image_mime(png())).toBe('image/png');
	expect(image_mime(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))).toBe(
		'image/jpeg',
	);
	expect(image_mime(Buffer.from('GIF89a....'))).toBe('image/gif');
	expect(
		image_mime(Buffer.from('RIFF\0\0\0\0WEBPVP8 ', 'latin1')),
	).toBe('image/webp');
	expect(image_mime(Buffer.from('hello world'))).toBeUndefined();
});

test('load_image checks existence, file type, magic bytes and size', async () => {
	const { dir, done } = sandbox();

	try {
		const ok = join(dir, 'ok.png');
		writeFileSync(ok, png());
		const loaded = await load_image(ok, 'image/png');
		expect(loaded).toMatchObject({
			name: 'ok.png',
			path: ok,
			mime: 'image/png',
			bytes: 33,
			data: png().toString('base64'),
		});
		// The extension says jpeg but the bytes are a PNG.
		expect(await load_image(ok, 'image/jpeg')).toBeUndefined();
		const fake = join(dir, 'fake.png');
		writeFileSync(fake, 'not an image');
		expect(await load_image(fake, 'image/png')).toBeUndefined();
		expect(
			await load_image(join(dir, 'missing.png'), 'image/png'),
		).toBeUndefined();
		const folder = join(dir, 'folder.png');
		mkdirSync(folder);
		expect(await load_image(folder, 'image/png')).toBeUndefined();
		const link = join(dir, 'link.png');
		symlinkSync(ok, link);
		expect(await load_image(link, 'image/png')).toBeDefined();
		const exact = join(dir, 'exact.png');
		writeFileSync(exact, png(1, 1, max_attachment_bytes - 33));
		expect((await load_image(exact, 'image/png'))?.bytes).toBe(
			max_attachment_bytes,
		);
		const big = join(dir, 'big.png');
		writeFileSync(big, png(1, 1, max_attachment_bytes - 32));
		expect(await load_image(big, 'image/png')).toBeUndefined();
	} finally {
		done();
	}
});

test('attach_images swaps valid paths for numbered chips and leaves the rest', async () => {
	const { dir, done } = sandbox();

	try {
		writeFileSync(join(dir, 'a b.png'), png());
		writeFileSync(join(dir, 'bad.png'), 'nope');
		const text = `compare "${join(dir, 'a b.png')}" with ${join(dir, 'bad.png')} and ${pathToFileURL(join(dir, 'a b.png')).href}`;
		const result = await attach_images(text, dir, 3);
		expect(result.text).toBe(
			`compare [Image #3] with ${join(dir, 'bad.png')} and [Image #4]`,
		);
		expect(result.attachments.map((a) => a.token)).toEqual([
			'[Image #3]',
			'[Image #4]',
		]);
		const relative = await attach_images('a b.png', dir, 1);
		expect(relative.attachments).toHaveLength(0);
		const rel = await attach_images('\\a\\ b.png', dir, 1);
		expect(rel.text).toBe('\\a\\ b.png'.replace(/.*/, '[Image #1]'));
	} finally {
		done();
	}
});

test('attach_images stops at the image limit and says so', async () => {
	const { dir, done } = sandbox();

	try {
		writeFileSync(join(dir, 'a.png'), png());
		const text = `${join(dir, 'a.png')} ${join(dir, 'a.png')} ${join(dir, 'a.png')}`;
		const result = await attach_images(text, dir, 1, [{}, {}]);
		expect(result.attachments).toHaveLength(2);
		expect(result.text).toBe(
			`[Image #1] [Image #2] ${join(dir, 'a.png')}`,
		);
		expect(result.notice).toBe('At most 4 images per message.');
		expect((await attach_images('hi', dir, 1)).notice).toBe('');
	} finally {
		done();
	}
});

test('finalize drops removed chips and renumbers in order', () => {
	const mk = (n: number) => ({
		token: `[Image #${n}]`,
		name: `${n}.png`,
		path: `/${n}.png`,
		mime: 'image/png',
		bytes: n,
		data: String(n),
	});

	const result = finalize('b [Image #3] a [Image #1]', [
		mk(1),
		mk(2),
		mk(3),
	]);

	expect(result.text).toBe('b [Image #1] a [Image #2]');
	expect(result.images.map((i) => i.name)).toEqual([
		'3.png',
		'1.png',
	]);
	expect(result.images[0]).toStrictEqual({
		name: '3.png',
		mime: 'image/png',
		data: '3',
		bytes: 3,
	});
});

test('a chip is removed whole by backspace right after it', () => {
	expect(remove_chip_before('see [Image #12] now', 15)).toEqual({
		text: 'see  now',
		caret: 4,
		token: '[Image #12]',
	});
	expect(remove_chip_before('see [Image #1] now', 5)).toBeUndefined();
	expect(
		chip_line({ token: '[Image #1]', name: 'S.png', bytes: 219136 }),
	).toBe('[Image #1] S.png · 214 KB');
});

test('reads dimensions from PNG, GIF and JPEG headers', () => {
	expect(image_dimensions(png(640, 480))).toEqual({
		width: 640,
		height: 480,
	});
	const gif = Buffer.alloc(13);
	gif.write('GIF89a');
	gif.writeUInt16LE(20, 6);
	gif.writeUInt16LE(10, 8);
	expect(image_dimensions(gif)).toEqual({ width: 20, height: 10 });

	const jpeg = Buffer.from([
		0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00, 0xff, 0xc0, 0x00,
		0x0b, 0x08, 0x00, 0x32, 0x00, 0x64, 0x01, 0x00, 0x00,
	]);

	expect(image_dimensions(jpeg)).toEqual({ width: 100, height: 50 });
});
