import { expect, test } from 'vite-plus/test';
import { to_pcm } from './pcm.ts';

const samples = (values: number[]) => new Float32Array(values);

const ints = (pcm: Uint8Array) => {
	const view = new DataView(pcm.buffer);

	return Array.from({ length: pcm.byteLength / 2 }, (_, i) =>
		view.getInt16(i * 2, true),
	);
};

test('48 kHz becomes 16 kHz by averaging each three samples', () => {
	expect(
		ints(to_pcm(samples([0.5, 0.5, 0.5, -1, -1, -1]), 48_000)),
	).toEqual([16384, -32767]);
});

test('16 kHz passes through, and loud samples are clipped', () => {
	expect(ints(to_pcm(samples([0, 2, -2]), 16_000))).toEqual([
		0, 32767, -32767,
	]);
});

test('an incomplete span at the end is left out', () => {
	expect(
		to_pcm(samples([0.1, 0.1, 0.1, 0.1]), 48_000).byteLength,
	).toBe(2);
});
