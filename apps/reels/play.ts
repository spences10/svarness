/**
 * Plays every reel to its end in both shapes, at real speed, and fails
 * if one does not end, or the page logs an error on the way.
 *
 *   pnpm run reels:build && pnpm run reels:play
 */
import { chromium } from 'playwright';
import { serve_stage } from './serve.ts';
import { frames, reel_names, shapes } from './src/stage/frames.ts';

await using stage = await serve_stage(5243);
await using browser = await chromium.launch();

const reel_runs = await Promise.allSettled(
	reel_names.flatMap((scene) =>
		shapes.map(async (shape) => {
			await using page = await browser.newPage({
				viewport: frames[shape],
			});

			return await stage.play(page, scene, shape, 'midnight');
		}),
	),
);

for (const result of reel_runs) {
	if (result.status === 'rejected') {
		console.error(result.reason);
		process.exitCode = 1;
	} else
		for (const problem of result.value) {
			console.error(problem);
			process.exitCode = 1;
		}
}

if (!process.exitCode)
	console.log(`${reel_runs.length} reels played to the end.`);
