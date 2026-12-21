import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';
import tailwindcss from '@tailwindcss/vite';
import { mdsvex } from 'mdsvex';
import { defineConfig } from 'vite-plus';
import { doc_href, has_description } from './src/lib/docs/links.ts';
import { discover_extensions } from './src/lib/server/registry.ts';

const docs_folder = fileURLToPath(
	new URL('../../docs/', import.meta.url),
);

const published = new Set(
	readdirSync(docs_folder)
		.filter((file) => file.endsWith('.md'))
		.filter((file) =>
			has_description(readFileSync(`${docs_folder}${file}`, 'utf8')),
		)
		.map((file) => file.slice(0, -'.md'.length)),
);

export default defineConfig({
	server: { port: 5250, strictPort: true },
	preview: { port: 5250, strictPort: true },
	resolve: {
		alias: {
			$repo: fileURLToPath(new URL('../..', import.meta.url)),
		},
	},
	plugins: [
		{
			name: 'extension-catalogue',
			configureServer(server) {
				let catalogue:
					| ReturnType<typeof discover_extensions>
					| undefined;

				server.middlewares.use(
					'/api/extensions',
					async (_request, response) => {
						try {
							catalogue ??= discover_extensions();
							response.setHeader('Content-Type', 'application/json');
							response.end(JSON.stringify(await catalogue));
						} catch {
							catalogue = undefined;
							response.writeHead(503).end();
						}
					},
				);
			},
		},
		tailwindcss(),
		mdsvex({
			extensions: ['.md'],
			heading_ids: true,
			components: ['#lib/markdown/components.ts'],
			rewrite: (url, { filename }) =>
				filename?.startsWith(docs_folder)
					? doc_href(
							url,
							filename.slice(docs_folder.length, -'.md'.length),
							published,
						)
					: undefined,
		}),
		sveltekit({
			adapter: adapter({ strict: true }),
			preprocess: vitePreprocess(),
			prerender: {
				handleHttpError: 'fail',
				handleMissingId: 'fail',
			},
		}),
	],
	test: {
		expect: { requireAssertions: true },
		environment: 'node',
		include: ['src/**/*.test.ts'],
	},
});
