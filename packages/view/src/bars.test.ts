import { expect, test } from 'vite-plus/test';
import { bar } from './bars.ts';

test('a bar fills whole cells and pads the rest with shade', () => {
	expect(bar(0, 20)).toBe('░'.repeat(20));
	expect(bar(0.5, 20)).toBe('█'.repeat(10) + '░'.repeat(10));
	expect(bar(1, 20)).toBe('█'.repeat(20));
});

test('a bar never draws a partial block that leaves a dark sliver', () => {
	for (let n = 0; n <= 100; n++) {
		const drawn = bar(n / 100, 20);
		expect(drawn).toMatch(/^█*░*$/);
		expect(drawn).toHaveLength(20);
	}
});

test('a bar clamps fractions outside 0..1', () => {
	expect(bar(-1, 4)).toBe('░░░░');
	expect(bar(2, 4)).toBe('████');
});
