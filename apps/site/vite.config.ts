import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';
import { mdsvex } from 'mdsvex';
import { defineConfig } from 'vite-plus';
import { doc_href, has_description } from './src/lib/docs/links.ts';

const repo = fileURLToPath(new URL('../..', import.meta.url));

// The repository's docs/*.md, read where they are: one source.
const docs_folder = fileURLToPath(
	new URL('../../docs/', import.meta.url),
);

// The docs the site publishes, so a link to any other file in docs/
// leads to GitHub.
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
		// The repository's own content the site publishes, read in
		// place: docs/*.md and the images in assets/. Content, not
		// another package's source.
		alias: {
			$repo: repo,
		},
	},
	plugins: [
		// The docs compile to Svelte components. Their links between
		// docs become site addresses; links to code lead to GitHub.
		mdsvex({
			extensions: ['.md'],
			heading_ids: true,
			components: ['#lib/markdown-components.ts'],
			rewrite: (url, { filename }) =>
				filename?.startsWith(docs_folder)
					? doc_href(
							url,
							filename.slice(docs_folder.length, -'.md'.length),
							published,
							(path) => existsSync(join(repo, path)),
						)
					: undefined,
		}),
		sveltekit({
			// Every page is built ahead as a file; Cloudflare Pages serves
			// the folder.
			adapter: adapter({ strict: true }),
			preprocess: vitePreprocess(),
			prerender: {
				// A link to a missing page or heading fails the build.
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
