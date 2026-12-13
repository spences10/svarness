/**
 * Serves the built stage (apps/site/static/reels/build) for the stills
 * and play scripts, at /reels/build/ as on the site.
 */
import { themes } from '@svarness/view';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Page } from 'playwright';
import { demo_hash } from './src/stage/fake-server.ts';
import { reel_names } from './src/stage/frames.ts';

export const built = fileURLToPath(
	new URL('../site/static/reels/build/', import.meta.url),
);

const view_path = `views/${demo_hash}.html`;

export const demo_file = fileURLToPath(
	new URL(`../site/static/${view_path}`, import.meta.url),
);

export const scenes = reel_names;

export const theme_slugs = themes.map((theme) =>
	theme.name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
);

const types = new Map([
	['.html', 'text/html; charset=utf-8'],
	['.js', 'text/javascript; charset=utf-8'],
	['.css', 'text/css; charset=utf-8'],
]);

export async function serve_stage(port: number) {
	const server = createServer(async (request, response) => {
		const path = new URL(
			request.url ?? '/',
			'http://localhost',
		).pathname
			.replace(/^\/reels\/build\//, '')
			.replace(/^\//, '');

		const file =
			path === view_path
				? demo_file
				: resolve(built, path || 'index.html');

		// Only files inside the built stage and its one prebuilt view.
		const body =
			file === demo_file || file.startsWith(built)
				? await readFile(file).catch(() => undefined)
				: undefined;

		if (!body) {
			response.writeHead(404).end('Not found');

			return;
		}

		response
			.writeHead(200, {
				'content-type':
					types.get(extname(file)) ?? 'application/octet-stream',
			})
			.end(body);
	});

	await new Promise<void>((done) => server.listen(port, done));

	return {
		async play(
			page: Page,
			scene: string,
			shape: string,
			theme: string,
			still = false,
		) {
			const url = `http://localhost:${port}/reels/build/index.html?scene=${scene}&shape=${shape}&theme=${theme}${still ? '&still' : ''}`;
			const controller = new AbortController();
			const fail = (error: Error) => controller.abort(error);

			page.on('pageerror', fail);

			try {
				const [message] = await Promise.all([
					page.waitForEvent('console', {
						signal: controller.signal,
						timeout: still ? 20_000 : 90_000,
						predicate: (log) =>
							log.type() === 'error' ||
							log.text() === `reel-ended:${scene}`,
					}),
					page.goto(url),
				]);

				if (message.type() === 'error')
					throw new Error(message.text());
			} catch (cause) {
				throw new Error(
					`${scene} (${shape}, ${theme}) did not end.`,
					{ cause: controller.signal.reason ?? cause },
				);
			} finally {
				page.off('pageerror', fail);
				controller.abort();
			}
		},
		[Symbol.asyncDispose]: () => server[Symbol.asyncDispose](),
	};
}
