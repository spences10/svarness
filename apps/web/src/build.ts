// Builds the browser client and the view frame runtime with Vite (rolldown) and
// a small Svelte plugin. Nothing here is imported by the page; it only runs in
// the terminal process, and only when the build is not prebuilt (see below).
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compile, compileModule } from 'svelte/compiler';
import type { Plugin } from 'vite';

const entry = fileURLToPath(
	new URL('./client/main.ts', import.meta.url),
);

const frame_entry = fileURLToPath(
	new URL('./frame/runtime.ts', import.meta.url),
);

const module_path = (id: string) => id.split('?')[0] ?? id;

// Svelte for the browser: components, and rune modules once Vite has
// stripped their types. LayerChart ships scoped styles with its components;
// the app's own styles are external (app.css).
export const svelte_client_plugins: Plugin[] = [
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

// The frame needs three helpers from @svarness/view; its index also loads the
// syntax highlighter and every theme.
const frame_plugin: Plugin = {
	name: 'svarness-frame',
	enforce: 'pre',
	resolveId(source) {
		if (source !== '@svarness/view') return;

		return join(
			dirname(fileURLToPath(import.meta.resolve('@svarness/view'))),
			'__frame__.ts',
		);
	},
	load(id) {
		if (!/[\\/]__frame__\.ts$/.test(id)) return;

		return [
			`export { bar, sparkline } from './bars.ts';`,
			`export { css_theme } from './theme.ts';`,
			`export { view_cut_text } from './wording/directive.ts';`,
		].join('\n');
	},
};

// One browser script from an entry file: no imports left, no files written.
export async function bundle_script(
	input: string,
	format: 'es' | 'iife',
	plugins: Plugin[],
): Promise<string> {
	const { build } = await import('vite');

	const result = await build({
		configFile: false,
		logLevel: 'silent',
		plugins,
		build: {
			write: false,
			minify: true,
			emptyOutDir: false,
			// Each server exposes just one script, including LayerChart's lazy imports.
			rolldownOptions: { output: { codeSplitting: false } },
			lib: { entry: input, formats: [format], name: 'svarness' },
		},
	});

	const output = Array.isArray(result) ? result[0] : result;

	if (!output || !('output' in output))
		throw new Error('Client build failed.');
	const js = output.output.find((chunk) => chunk.type === 'chunk');

	if (!js) throw new Error('Client build failed.');

	return js.code;
}

// Defined by the published package's build (apps/terminal/build.ts). There
// the client, its stylesheet and the frame runtime are built ahead of time
// into dist/web/, next to the bundle, and read from there instead of being
// compiled from these sources, which the package does not ship.
declare const SVARNESS_PREBUILT: boolean;

const prebuilt = (name: string) =>
	readFile(join(import.meta.dirname, 'web', name), 'utf8');

export const build_client = (): Promise<string> =>
	typeof SVARNESS_PREBUILT !== 'undefined'
		? prebuilt('client.js')
		: bundle_script(entry, 'es', svelte_client_plugins);

// Svelte, @svarness/ui and the page's primitives for a view's frame; see
// frame/runtime.ts.
export const build_frame_runtime = (): Promise<string> =>
	typeof SVARNESS_PREBUILT !== 'undefined'
		? prebuilt('frame.js')
		: bundle_script(frame_entry, 'iife', [
				frame_plugin,
				...svelte_client_plugins,
			]);

export const build_dashboard = (): Promise<string> =>
	typeof SVARNESS_PREBUILT !== 'undefined'
		? prebuilt('dashboard.js')
		: bundle_script(
				fileURLToPath(
					new URL('./dashboard/main.ts', import.meta.url),
				),
				'es',
				svelte_client_plugins,
			);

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
