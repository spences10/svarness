import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';
import tailwindcss from '@tailwindcss/vite';
import { mdsvex } from 'mdsvex';
import { defineConfig } from 'vite-plus';
import {
	has_description,
	repository_href,
} from './src/lib/docs/links.ts';

const root = fileURLToPath(new URL('../../', import.meta.url));
const docs_folder = root + 'docs/';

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
		tailwindcss(),
		mdsvex({
			extensions: ['.md'],
			heading_ids: true,
			components: ['#lib/markdown/components.ts'],
			rewrite(url, { filename }) {
				if (!filename?.startsWith(root)) return;
				const file = filename.slice(root.length);

				if (file.startsWith('docs/') || file.startsWith('security/'))
					return repository_href(url, file, published);
			},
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
