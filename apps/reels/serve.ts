/**
 * Serves the built stage (apps/site/static/reels/build) for the stills
 * and play scripts, at /reels/build/ as on the site.
 */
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

export function serve_stage(port: number) {
	const server = Bun.serve({
		port,
		async fetch(request) {
			const path = new URL(request.url).pathname.replace(
				/^\/reels\/build\//,
				'',
			);

			const file = Bun.file(built + (path || 'index.html'));

			return (await file.exists())
				? new Response(file)
				: new Response('Not found', { status: 404 });
		},
	});

	return {
		url: (
			scene: string,
			shape: string,
			theme: string,
			still = false,
		) =>
			`http://localhost:${port}/reels/build/index.html?scene=${scene}&shape=${shape}&theme=${theme}${still ? '&still' : ''}`,
		stop: () => server.stop(true),
	};
}
