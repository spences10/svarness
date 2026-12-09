/**
 * Takes each reel's last frame, in both shapes and every theme, into
 * the site, which shows it until the reel runs.
 *
 *   pnpm run reels:build && pnpm run reels:stills
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium, type Page } from 'playwright';
import { scenes, serve_stage, theme_slugs } from './serve.ts';
import { frames, shapes } from './src/stage/frames.ts';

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

const stage = await serve_stage(5241);
const browser = await chromium.launch();
const encoder = await browser.newPage();

mkdirSync(to, { recursive: true });

try {
	for (const shape of shapes)
		for (const theme of theme_slugs) {
			const page = await browser.newPage({ viewport: frames[shape] });

			for (const scene of scenes) {
				await page.goto('about:blank');

				const ended = page
					.waitForEvent('console', {
						predicate: (message) =>
							message.text() === `reel-ended:${scene}`,
						timeout: 20_000,
					})
					.catch(() => {
						throw new Error(`${scene} did not end.`);
					});

				await page.goto(stage.url(scene, shape, theme, true));
				await ended;
				// End on the newest text, as a reader who watched it would.
				await page.evaluate(() => {
					const scroller = document.querySelector('.transcript-wrap');

					scroller?.scrollTo({ top: scroller.scrollHeight });
				});
				await page.waitForTimeout(400);

				const png = await page.screenshot();

				writeFileSync(
					`${to}${scene}-${shape}-${theme}.webp`,
					await webp(encoder, png),
				);
				console.log(`${scene} ${shape} ${theme}`);
			}

			await page.close();
		}
} finally {
	await browser.close();
	await stage.stop();
}
