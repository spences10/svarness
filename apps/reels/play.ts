/**
 * Plays every reel to its end in both shapes, at real speed, and fails
 * if one does not end, or the page logs an error on the way.
 *
 *   pnpm run reels:build && pnpm run reels:play
 */
import { chromium, type Browser } from 'playwright';
import { scenes, serve_stage } from './serve.ts';
import { frames, shapes } from './src/stage/frames.ts';
import type { Shape } from './src/stage/types.ts';

const longest_ms = 90_000;
const stage = await serve_stage(5243);

async function play(browser: Browser, scene: string, shape: Shape) {
	const page = await browser.newPage({ viewport: frames[shape] });
	const problems: string[] = [];

	page.on('pageerror', (error) => problems.push(error.message));
	page.on('console', (message) => {
		if (message.type() === 'error') problems.push(message.text());
	});

	const ended = page.waitForEvent('console', {
		predicate: (message) => message.text() === `reel-ended:${scene}`,
		timeout: longest_ms,
	});

	await page.goto(stage.url(scene, shape, 'midnight'));

	try {
		await ended;
	} catch {
		problems.push(`did not end within ${longest_ms / 1000}s`);
	}

	await page.close();

	return problems.map((problem) => `${scene} (${shape}): ${problem}`);
}

const browser = await chromium.launch();

try {
	const results = await Promise.all(
		scenes.flatMap((scene) =>
			shapes.map((shape) => play(browser, scene, shape)),
		),
	);

	const problems = results.flat();

	for (const problem of problems) console.error(problem);

	if (problems.length) process.exitCode = 1;
	else
		console.log(
			`${scenes.length * shapes.length} reels played to the end.`,
		);
} finally {
	await browser.close();
	await stage.stop();
}
