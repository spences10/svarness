import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { compile, compileModule } from 'svelte/compiler';
import type { Plugin } from 'vite';

const module_path = (id: string) => id.split('?')[0] ?? id;

// Compile components before Vite transforms them, and rune modules once
// Vite has stripped their types. LayerChart ships scoped styles.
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

// apps/terminal/build.ts ships the two assets in dist/web/ next to the bundle.
declare const SVARNESS_PREBUILT: boolean;

const prebuilt = (name: string) =>
	readFile(join(import.meta.dirname, 'web', name), 'utf8');

export async function build_dashboard(): Promise<string> {
	if (typeof SVARNESS_PREBUILT !== 'undefined')
		return prebuilt('dashboard.js');

	const { build } = await import('vite');

	const result = await build({
		configFile: false,
		logLevel: 'silent',
		plugins,
		build: {
			write: false,
			minify: true,
			// Serve one script, including LayerChart's lazy imports.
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

	if (!js) throw new Error('Dashboard build failed.');

	return js.code;
}

export async function stylesheet(): Promise<string> {
	if (typeof SVARNESS_PREBUILT !== 'undefined')
		return prebuilt('app.css');

	const sheets = await Promise.all(
		['app', 'timeline', 'reports'].map((name) =>
			readFile(
				join(import.meta.dirname, 'client', name + '.css'),
				'utf8',
			),
		),
	);

	return sheets.join('\n');
}
