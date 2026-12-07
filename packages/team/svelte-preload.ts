// Compile .svelte.ts rune modules for headless tests; the terminal app uses opentui-svelte's preload.
import { plugin } from 'bun';
import { compileModule } from 'svelte/compiler';

plugin({
	name: 'svelte-modules',
	setup(build) {
		const transpiler = new Bun.Transpiler({ loader: 'ts' });
		build.onLoad({ filter: /\.svelte\.ts$/ }, async ({ path }) => ({
			contents: compileModule(
				transpiler.transformSync(await Bun.file(path).text()),
				{ filename: path, generate: 'client' },
			).js.code,
			loader: 'js',
		}));
	},
});
