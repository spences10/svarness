import {
	art_cell,
	splash_size,
	SplashScene,
	themes,
	typed_facts,
} from '@svarness/view';
import { testRender } from 'opentui-svelte';
import { expect, test } from 'vite-plus/test';
import Splash from './test/splash-host.svelte';

const theme = themes[0];

// How bright the scene is overall, 0 to 255.
const brightness = (pixels: Uint8Array) =>
	pixels.reduce((total, value) => total + value, 0) / pixels.length;

const scene = (animate: boolean) => {
	const size = splash_size(100, { width: 5, height: 11 });

	if (!size) throw new Error('100 columns should fit the sign');

	return new SplashScene(size, theme.background, { animate });
};

test('the sign is a square of whole cells, and needs room for its tile', () => {
	const cell = { width: 5, height: 11 };
	const size = splash_size(100, cell);

	expect(size?.rows).toBe(13);
	expect(size && Math.abs(size.width - size.height)).toBeLessThan(11);
	expect(splash_size(10, cell)?.columns).toBe(10);
	expect(splash_size(3, cell)).toBeUndefined();
});

test('art pixels are a whole number of screen pixels when the cell allows', () => {
	expect(art_cell({ width: 10, height: 22 })).toEqual({
		width: 5,
		height: 11,
	});
	expect(art_cell({ width: 9, height: 18 })).toEqual({
		width: 3,
		height: 6,
	});
});

test('the still sign is lit at once and never ticks', () => {
	const still = scene(false);

	expect(still.done).toBe(true);
	expect(brightness(still.render())).toBeGreaterThan(20);
});

test('the sign starts dark and ends as the still sign', () => {
	const animated = scene(true);
	const dark = brightness(animated.render());

	while (!animated.done) animated.step(1 / 24);
	const lit = animated.render();

	expect(dark).toBeLessThan(brightness(lit));
	expect(lit).toEqual(scene(false).render());
});

test('a lit sign is not redrawn: the frame count stays put', () => {
	const still = scene(false);

	still.render();
	const { frame } = still;

	still.step(1);
	still.render();
	expect(still.frame).toBe(frame);
});

test('without images the splash draws the sign as blocks, with the facts under it', async () => {
	const ui = await testRender(Splash, {
		width: 100,
		height: 24,
		props: {
			theme,
			width: 96,
			animate: false,
			facts: [{ label: 'version', value: 'svarness 1.2.3' }],
		},
	});

	await ui.renderOnce();
	const frame = ui.captureCharFrame();

	expect(frame).toMatch(/[▀▄█▌▐▖▗▘▝▚▞▙▛▜▟]/);
	expect(frame).toContain('version  svarness 1.2.3');
});

test('the facts type out a line at a time, labels in one column', () => {
	const facts = [
		{ label: 'version', value: 'svarness 1.2.3' },
		{ label: 'runtime', value: 'Node 26' },
	];

	expect(typed_facts(facts, 0)).toEqual([
		{ label: '', value: '' },
		{ label: '', value: '' },
	]);
	expect(typed_facts(facts, 0.1)).toEqual([
		{ label: 'version  ', value: 'sv' },
		{ label: '', value: '' },
	]);
	expect(typed_facts(facts, Infinity)[1]).toEqual({
		label: 'runtime  ',
		value: 'Node 26',
	});
});
