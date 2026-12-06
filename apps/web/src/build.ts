// Builds the browser client and the view frame runtime, with Bun.build and a
// small Svelte plugin.
// Nothing here is imported by the page; it only runs in the terminal process.
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compile, compileModule } from 'svelte/compiler';

const entry = fileURLToPath(
	new URL('./client/main.ts', import.meta.url),
);

const frame_entry = fileURLToPath(
	new URL('./frame/runtime.ts', import.meta.url),
);

export const svelte_plugin: Bun.BunPlugin = {
	name: 'svelte-client',
	setup(build) {
		const transpiler = new Bun.Transpiler({ loader: 'ts' });
		build.onLoad({ filter: /\.svelte$/ }, async ({ path }) => ({
			contents: compile(await Bun.file(path).text(), {
				filename: path,
				generate: 'client',
				css: 'external',
			}).js.code,
			loader: 'js',
		}));
		build.onLoad({ filter: /\.svelte\.ts$/ }, async ({ path }) => ({
			contents: compileModule(
				transpiler.transformSync(await Bun.file(path).text()),
				{ filename: path, generate: 'client' },
			).js.code,
			loader: 'js',
		}));
	},
};

// The frame needs four helpers from @svarness/view; its index also loads the
// syntax highlighter and every theme.
const frame_plugin: Bun.BunPlugin = {
	name: 'svarness-frame',
	setup(build) {
		const src = dirname(
			fileURLToPath(import.meta.resolve('@svarness/view')),
		);

		build.onResolve({ filter: /^@svarness\/view$/ }, () => ({
			path: join(src, '__frame__.ts'),
		}));
		build.onLoad({ filter: /[\\/]__frame__\.ts$/ }, () => ({
			contents: [
				`export { bar, sparkline } from './bars';`,
				`export { safe_href } from './format';`,
				`export { css_theme } from './theme';`,
			].join('\n'),
			loader: 'ts',
		}));
	},
};

async function bundle(
	entry: string,
	format: 'esm' | 'iife',
	plugins: Bun.BunPlugin[],
): Promise<string> {
	const result = await Bun.build({
		entrypoints: [entry],
		target: 'browser',
		format,
		minify: true,
		plugins,
	});

	if (!result.success || !result.outputs.length)
		throw new Error(
			result.logs
				.map((log) => log.message)
				.join('\n')
				.slice(0, 2000) || 'Client build failed.',
		);
	const js = result.outputs.find((o) => o.kind === 'entry-point');

	return (js ?? result.outputs[0]).text();
}

// Defined by the published package's build (apps/terminal/build.ts). There
// the client, its stylesheet and the frame runtime are built ahead of time
// into dist/web/, next to the bundle, and read from there instead of being
// compiled from these sources, which the package does not ship.
declare const SVARNESS_PREBUILT: boolean;

const prebuilt = (name: string) =>
	typeof SVARNESS_PREBUILT !== 'undefined'
		? Bun.file(
				fileURLToPath(new URL(`./web/${name}`, import.meta.url)),
			).text()
		: undefined;

export const build_client = (): Promise<string> =>
	prebuilt('client.js') ?? bundle(entry, 'esm', [svelte_plugin]);

// Svelte, @svarness/ui and the page's primitives for a view's frame; see
// frame/runtime.ts.
export const build_frame_runtime = (): Promise<string> =>
	prebuilt('frame.js') ??
	bundle(frame_entry, 'iife', [frame_plugin, svelte_plugin]);

export const stylesheet = (): Promise<string> =>
	prebuilt('app.css') ??
	Bun.file(
		fileURLToPath(new URL('./client/app.css', import.meta.url)),
	).text();
