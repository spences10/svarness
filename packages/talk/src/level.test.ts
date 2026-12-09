import { expect, test } from 'vite-plus/test';
import { mic_level } from './level.ts';

const tone = (amplitude: number) => {
	const pcm = new Uint8Array(640);
	const view = new DataView(pcm.buffer);

	for (let i = 0; i < 320; i++)
		view.setInt16(i * 2, i % 2 ? amplitude : -amplitude, true);

	return pcm;
};

test('silence is the lowest bar and a loud signal the highest', () => {
	expect(mic_level(new Uint8Array(640))).toBe(0);
	expect(mic_level(tone(30_000))).toBe(7);
	expect(mic_level(tone(300))).toBeGreaterThan(0);
	expect(mic_level(tone(300))).toBeLessThan(7);
});
