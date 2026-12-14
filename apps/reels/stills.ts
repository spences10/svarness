/** Export the last frame directly from the player's canvas. */
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { serve_stage } from './serve.ts';
import { frames, reel_names, shapes } from './src/frames.ts';
import { reel_palettes } from './src/palette.ts';

const folder = new URL('../site/src/lib/reels/', import.meta.url);
await using stage = await serve_stage();
await using browser = await chromium.launch();

mkdirSync(folder, { recursive: true });

for (const shape of shapes) {
	await using page = await browser.newPage({
		viewport: frames[shape],
	});

	for (const { slug } of reel_palettes) {
		for (const scene of reel_names) {
			await stage.play(page, scene, shape, slug, true);

			const image = await page
				.locator('canvas')
				.evaluate((canvas: HTMLCanvasElement) =>
					canvas.toDataURL('image/webp', 0.92),
				);

			const file = `${scene}-${shape}-${slug}.webp`;

			writeFileSync(
				new URL(file, folder),
				Buffer.from(image.split(',')[1], 'base64'),
			);
			console.log(file);
		}
	}
}
