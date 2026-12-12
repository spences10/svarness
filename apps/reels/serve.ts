/**
 * Serves the built stage (apps/site/static/reels/build) for the stills
 * and play scripts, at /reels/build/ as on the site.
 */
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { themes } from '@svarness/view';
import type { ConsoleMessage, Page } from 'playwright';

export const built = fileURLToPath(
	new URL('../site/static/reels/build/', import.meta.url),
);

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

		const file = resolve(built, path || 'index.html');

		// Only files inside the built stage.
		const body = file.startsWith(built)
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
			const problems: string[] = [];

			const ended = page.waitForEvent('console', {
				predicate: (log) => log.text() === `reel-ended:${scene}`,
				timeout: still ? 20_000 : 90_000,
			});

			const on_error = (error: Error) => problems.push(error.message);

			const on_log = (log: ConsoleMessage) => {
				if (log.type() === 'error') problems.push(log.text());
			};

			page.on('pageerror', on_error);
			page.on('console', on_log);

			try {
				await Promise.all([ended, page.goto(url)]);
			} catch (cause) {
				throw new Error(
					`${scene} (${shape}, ${theme}) did not end.`,
					{ cause },
				);
			} finally {
				page.off('pageerror', on_error);
				page.off('console', on_log);
			}

			return problems.map(
				(problem) => `${scene} (${shape}, ${theme}): ${problem}`,
			);
		},
		[Symbol.asyncDispose]: () => server[Symbol.asyncDispose](),
	};
}
