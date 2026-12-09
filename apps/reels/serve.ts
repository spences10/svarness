/**
 * Serves the built stage (apps/site/static/reels/build) for the stills
 * and play scripts, at /reels/build/ as on the site.
 */
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { themes } from '@svarness/view';
import { reel_names } from './src/stage/frames.ts';

export const built = fileURLToPath(
	new URL('../site/static/reels/build/', import.meta.url),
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
		url: (
			scene: string,
			shape: string,
			theme: string,
			still = false,
		) =>
			`http://localhost:${port}/reels/build/index.html?scene=${scene}&shape=${shape}&theme=${theme}${still ? '&still' : ''}`,
		stop: () =>
			new Promise<void>((done) => {
				server.close(() => done());
				server.closeAllConnections();
			}),
	};
}
