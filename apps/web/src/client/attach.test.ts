import { expect, test } from 'vite-plus/test';
import {
	finalize_uploads,
	reject_reason,
	type Held,
} from './attach.ts';

const held = (n: number): Held => ({
	name: `${n}.png`,
	mime: 'image/png',
	data: 'AAAA',
	url: 'data:image/png;base64,AAAA',
	token: `[Image #${n}]`,
});

test('finalize_uploads drops removed chips and renumbers in reading order', () => {
	const result = finalize_uploads(
		'b [Image #3] then a [Image #1] and [Image #2]',
		[held(1), held(2), held(3)],
	);

	expect(result.text).toBe(
		'b [Image #1] then a [Image #2] and [Image #3]',
	);
	expect(result.images.map((i) => i.name)).toEqual([
		'3.png',
		'1.png',
		'2.png',
	]);
	expect(result.images[0]).toStrictEqual({
		name: '3.png',
		mime: 'image/png',
		data: 'AAAA',
	});

	const removed = finalize_uploads('only [Image #2]', [
		held(1),
		held(2),
	]);

	expect(removed.text).toBe('only [Image #1]');
	expect(removed.images.map((i) => i.name)).toEqual(['2.png']);
});

test('reject_reason applies the type, size and count limits', () => {
	const file = (type: string, size = 10) =>
		({ name: 'f', type, size }) as File;

	expect(reject_reason(file('image/png'), 0)).toBeUndefined();
	expect(reject_reason(file('image/svg+xml'), 0)).toContain('Only');
	expect(reject_reason(file('image/png', 0), 0)).toContain('Only');
	expect(
		reject_reason(file('image/png', 5 * 1024 * 1024 + 1), 0),
	).toContain('Only');
	expect(reject_reason(file('image/png'), 4)).toContain('At most');
});
