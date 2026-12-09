import {
	boot_log,
	decrypt,
	halve_rows,
	splash_size,
	splash_tagline,
	SplashScene,
	themes,
} from '@svarness/view';
import { expect, test } from 'vite-plus/test';
import { testRender } from 'opentui-svelte';
import Splash from './splash.svelte';
import { retry_frame_waits } from './test-frames.ts';

const theme = themes[0];

const facts = [
	{ label: 'version', value: 'svarness 0.5.0' },
	{ label: 'workspace', value: 'svarness' },
];

// How bright the scene is overall, 0 to 255.
const brightness = (pixels: Uint8Array) => {
	let total = 0;

	for (let i = 0; i < pixels.length; i += 4)
		total += (pixels[i] + pixels[i + 1] + pixels[i + 2]) / 3;

	return total / (pixels.length / 4);
};

const scene = (animate: boolean) => {
	const size = splash_size(100, { width: 2, height: 2 });

	if (!size) throw new Error('100 columns should fit the sign');

	return new SplashScene(size, theme, { animate });
};

test('the sign needs room: too narrow a terminal has no scene', () => {
	expect(splash_size(20, { width: 2, height: 2 })).toBeUndefined();
	expect(splash_size(100, { width: 10, height: 20 })?.width).toBe(
		1000,
	);
});

test('the still sign is finished at once and never ticks', () => {
	const still = scene(false);

	expect(still.done).toBe(true);
	expect(brightness(still.render())).toBeGreaterThan(0);
});

test('powering on starts dark and ends close to the still sign', () => {
	const animated = scene(true);
	const still = brightness(scene(false).render());

	animated.step(0.02);
	expect(brightness(animated.render())).toBeLessThan(still);

	for (let t = 0; t < 6; t += 1 / 30) animated.step(1 / 30);
	expect(animated.done).toBe(true);
	expect(
		Math.abs(brightness(animated.render()) - still),
	).toBeLessThan(still * 0.15);
});

test('a stir keeps the scene ticking until it settles again', () => {
	const settled = scene(false);

	settled.stir(settled.size.width * 0.6, settled.size.height / 2);
	expect(settled.done).toBe(false);

	for (let t = 0; t < 2; t += 1 / 30) settled.step(1 / 30);
	expect(settled.done).toBe(true);
});

test('leaving fades the lit LEDs out', () => {
	const leaving = scene(false);
	const before = brightness(leaving.render());

	leaving.leave();

	for (let t = 0; t < 1.5; t += 1 / 30) leaving.step(1 / 30);
	expect(brightness(leaving.render())).toBeLessThan(before);
});

test('the tagline decrypts left to right and then reads in full', () => {
	expect(decrypt(splash_tagline, 0, 1, 2)).toBe('');
	const midway = decrypt(splash_tagline, 1.5, 1, 2);

	expect(midway).toHaveLength(splash_tagline.length);
	expect(midway.startsWith('A Svel')).toBe(true);
	expect(decrypt(splash_tagline, 2, 1, 2)).toBe(splash_tagline);
});

test('the boot log types its lines one after another', () => {
	expect(boot_log(facts, 0, 1)).toEqual([]);
	expect(boot_log(facts, 1.1, 1)).toEqual(['version  ']);
	expect(boot_log(facts, 10, 1)).toEqual([
		'version    svarness 0.5.0',
		'workspace  svarness',
	]);
});

test('the still splash shows the tagline and the whole boot log', async () => {
	const ui = retry_frame_waits(
		await testRender(Splash, {
			width: 100,
			height: 24,
			props: { theme, width: 100, facts, animate: false },
		}),
	);

	const frame = await ui.waitForFrame((s) => s.includes('workspace'));

	expect(frame).toContain(splash_tagline);
	expect(frame).toContain('version    svarness 0.5.0');
	expect(frame).toContain('workspace  svarness');
});

test('a narrow terminal shows the name as text', async () => {
	const ui = retry_frame_waits(
		await testRender(Splash, {
			width: 20,
			height: 10,
			props: { theme, width: 20, facts, animate: false },
		}),
	);

	expect(
		await ui.waitForFrame((s) => s.includes('SVARNESS')),
	).toContain('SVARNESS');
});

test('the icon alone is a square, settles once it has lit, and has no LEDs', () => {
	const size = splash_size(120, { width: 10, height: 22 }, 'icon');

	expect(size).toMatchObject({ width: 310, height: 308 });

	if (!size) return;
	const icon = new SplashScene(size, theme, { layout: 'icon' });

	for (let t = 0; t < 2; t += 1 / 15) icon.step(1 / 15);
	expect(icon.done).toBe(true);
	expect(brightness(icon.render())).toBeGreaterThan(0);
});

test('halving rows averages each pair, so square pixels fit block cells', () => {
	const pixels = new Uint8Array([0, 0, 0, 255, 200, 100, 50, 255]);

	expect([...halve_rows(pixels, 1, 2)]).toEqual([100, 50, 25, 255]);
});
