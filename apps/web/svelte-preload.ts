// Plain DOM Svelte for tests: rune modules compile for the client runtime,
// components compile for the server so `svelte/server` can render them. The
// terminal's opentui preload is deliberately not used here.
import { plugin } from 'bun';
import { compile, compileModule } from 'svelte/compiler';

plugin({
	name: 'svelte-web',
	setup(build) {
		const transpiler = new Bun.Transpiler({ loader: 'ts' });
		build.onLoad({ filter: /\.svelte\.ts$/ }, async ({ path }) => ({
			contents: compileModule(
				transpiler.transformSync(await Bun.file(path).text()),
				{ filename: path, generate: 'client' },
			).js.code,
			loader: 'js',
		}));
		build.onLoad({ filter: /\.svelte$/ }, async ({ path }) => ({
			contents: compile(await Bun.file(path).text(), {
				filename: path,
				generate: 'server',
			}).js.code,
			loader: 'js',
		}));
	},
});
