// Builds the browser client once, with Bun.build and a small Svelte plugin.
// Nothing here is imported by the page; it only runs in the terminal process.
import { fileURLToPath } from 'node:url';
import { compile, compileModule } from 'svelte/compiler';

const entry = fileURLToPath(
	new URL('./client/main.ts', import.meta.url),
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

export async function build_client(): Promise<string> {
	const result = await Bun.build({
		entrypoints: [entry],
		target: 'browser',
		format: 'esm',
		minify: true,
		plugins: [svelte_plugin],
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

export const stylesheet = () =>
	Bun.file(
		fileURLToPath(new URL('./client/app.css', import.meta.url)),
	).text();
