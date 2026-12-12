import { RequeuePlace } from '@svarness/view';
import { expect, test } from 'vite-plus/test';
import type { Attachment } from './attachments.ts';
import { DraftImages } from './draft-images.svelte.ts';

const chip = (n: number): Attachment => ({
	token: `[Image #${n}]`,
	path: `/x/${n}.png`,
	mime: 'image/png',
	data: 'AA==',
	name: `${n}.png`,
	bytes: 1,
});

test('chips are the attachments still named in the draft', () => {
	const images = new DraftImages();
	images.add([chip(1), chip(2)]);
	expect(images.chips('see [Image #2]').map((a) => a.token)).toEqual([
		'[Image #2]',
	]);
});

test('take spends the attachments and put_back returns them', () => {
	const images = new DraftImages();
	images.add([chip(1)]);
	const typed = images.plain('hello [Image #1]');
	const sent = images.take(typed);
	expect(sent.held).toHaveLength(1);
	expect(images.list).toEqual([]);
	images.put_back(sent.held);
	expect(images.list).toHaveLength(1);
});

test('a requeued item goes back to its place once', () => {
	const place = new RequeuePlace();
	expect(place.pending).toBe(false);
	place.set({ before: 4 });
	expect(place.pending).toBe(true);
	expect(place.take()).toBe(4);
	expect(place.take()).toBeUndefined();
	place.set(undefined);
	expect(place.pending).toBe(false);
});
