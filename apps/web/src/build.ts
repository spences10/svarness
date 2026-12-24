import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { compile, compileModule } from 'svelte/compiler';
import type { Plugin } from 'vite';

const module_path = (id: string) => id.split('?')[0] ?? id;

const plugins: Plugin[] = [
	{
		name: 'svelte-client',
		enforce: 'pre',
		async transform(_code, id) {
			const path = module_path(id);

			if (!path.endsWith('.svelte')) return;

			return {
				code: compile(await readFile(path, 'utf8'), {
					filename: path,
					generate: 'client',
					css: path.includes('/layerchart/')
						? 'injected'
						: 'external',
				}).js.code,
				map: null,
			};
		},
	},
	{
		name: 'svelte-client-modules',
		enforce: 'post',
		transform(code, id) {
			const path = module_path(id);

			if (!/\.svelte\.[jt]s$/.test(path)) return;

			return {
				code: compileModule(code, {
					filename: path,
					generate: 'client',
				}).js.code,
				map: null,
			};
		},
	},
];

declare const SVARNESS_PREBUILT: boolean;

const prebuilt = (name: string) =>
	readFile(join(import.meta.dirname, 'web', name), 'utf8');

export async function build_dashboard(extra: Plugin[] = []) {
	if (typeof SVARNESS_PREBUILT !== 'undefined') {
		const [js, css] = await Promise.all([
			prebuilt('dashboard.js'),
			prebuilt('app.css'),
		]);

		return { js, css };
	}

	const { default: tailwind } = await import('@tailwindcss/vite');
	const { build } = await import('vite');

	const result = await build({
		configFile: false,
		define: { 'process.env.NODE_ENV': '"production"' },
		logLevel: 'silent',
		plugins: [tailwind(), ...plugins, ...extra],
		build: {
			write: false,
			minify: true,
			rolldownOptions: { output: { codeSplitting: false } },
			lib: {
				entry: join(import.meta.dirname, 'dashboard/main.ts'),
				formats: ['es'],
			},
		},
	});

	const output = Array.isArray(result) ? result[0] : result;

	if (!output || !('output' in output))
		throw new Error('Dashboard build failed.');

	const js = output.output.find((chunk) => chunk.type === 'chunk');

	const css = output.output.find(
		(chunk) =>
			chunk.type === 'asset' && chunk.fileName.endsWith('.css'),
	);

	if (!js || css?.type !== 'asset')
		throw new Error('Dashboard build failed.');

	return {
		js: js.code,
		css:
			css.source instanceof Uint8Array
				? new TextDecoder().decode(css.source)
				: css.source,
	};
}
