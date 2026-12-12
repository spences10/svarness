/**
 * Takes each reel's last frame, in both shapes and every theme, into
 * the site, which shows it until the reel runs.
 *
 *   pnpm run reels:build && pnpm run reels:stills
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium, type Page } from 'playwright';
import { serve_stage, theme_slugs } from './serve.ts';
import { frames, reel_names, shapes } from './src/stage/frames.ts';

const to = fileURLToPath(
	new URL('../site/src/lib/reels/', import.meta.url),
);

/**
 * The screenshot as WebP, encoded by the browser in a blank page: the
 * stage replaces fetch, so it cannot read a data URL itself.
 */
async function webp(page: Page, png: Buffer) {
	const bytes = await page.evaluate(async (source) => {
		const response = await fetch(`data:image/png;base64,${source}`);
		const image = await createImageBitmap(await response.blob());
		const canvas = new OffscreenCanvas(image.width, image.height);

		canvas.getContext('2d')?.drawImage(image, 0, 0);

		const blob = await canvas.convertToBlob({
			type: 'image/webp',
			quality: 0.8,
		});

		return [...new Uint8Array(await blob.arrayBuffer())];
	}, png.toString('base64'));

	return Buffer.from(bytes);
}

await using stage = await serve_stage(5241);
await using browser = await chromium.launch();
const encoder = await browser.newPage();

mkdirSync(to, { recursive: true });

for (const shape of shapes)
	for (const theme of theme_slugs) {
		await using page = await browser.newPage({
			viewport: frames[shape],
		});

		for (const scene of reel_names) {
			await stage.play(page, scene, shape, theme, true);
			await page.waitForTimeout(400);

			const png = await page.screenshot();

			writeFileSync(
				`${to}${scene}-${shape}-${theme}.webp`,
				await webp(encoder, png),
			);
			console.log(`${scene} ${shape} ${theme}`);
		}
	}
