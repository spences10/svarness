/**
 * Plays every reel to its end in both shapes, at real speed, and fails
 * if one does not end, or the page logs an error on the way.
 *
 *   pnpm run reels:build && pnpm run reels:play
 */
import { chromium, type Page } from 'playwright';
import { serve_stage } from './serve.ts';
import { frames, reel_names, shapes } from './src/frames.ts';

// A resize must repaint even when playback won't advance to another frame.
async function check_resize(page: Page) {
	await page.evaluate(() => {
		window.postMessage({ reel_control: 'pause' }, location.origin);
	});
	await page.setViewportSize({ width: 1920, height: 1080 });
	await page.waitForFunction(() => {
		const canvas = document.querySelector('canvas')!;

		if (
			canvas.width !== Math.round(innerWidth * devicePixelRatio) ||
			canvas.height !== Math.round(innerHeight * devicePixelRatio)
		)
			return false;

		// Changing the bitmap dimensions alone would leave a blank canvas.
		const top = canvas
			.getContext('2d')!
			.getImageData(
				0,
				0,
				canvas.width,
				Math.ceil(canvas.height / 10),
			);

		const pixels = new Uint32Array(top.data.buffer);

		return pixels.some((pixel) => pixel !== pixels[0]);
	});
}

await using stage = await serve_stage();
await using browser = await chromium.launch();

const reel_runs = await Promise.allSettled(
	reel_names.flatMap((scene) =>
		shapes.map(async (shape) => {
			const resize = scene === 'views' && shape === 'wide';

			await using page = await browser.newPage({
				viewport: frames[shape],
				deviceScaleFactor: resize ? 1.25 : 1,
			});

			await stage.play(page, scene, shape, 'midnight');

			if (resize) await check_resize(page);
		}),
	),
);

for (const result of reel_runs) {
	if (result.status === 'rejected') {
		console.error(result.reason);
		process.exitCode = 1;
	}
}

if (!process.exitCode)
	console.log(`${reel_runs.length} reels played to the end.`);
