// Vite plugin for the test projects: compiles Svelte the way the app does
// at run time, so tests need no preload.
//
// - `.svelte.ts` and `.svelte.js` rune modules, ours and dependencies'
//   (opentui-svelte's helpers), compile for the client in every project
//   (types are already stripped by Vite when this runs), as in the build.
// - `.svelte` components compile for OpenTUI's custom renderer in the
//   terminal project (`components: 'terminal'`, as
//   `opentui-svelte/register` does when the app runs), and for the
//   server in the web project (`components: 'server'`) so
//   `svelte/server` can render them.
import { readFileSync } from 'node:fs';
import {
	compile_component,
	compile_svelte_module,
} from 'opentui-svelte/compile';
import { compile } from 'svelte/compiler';
import type { Plugin } from 'vite';

const file_of = (id: string) => id.split('?')[0] ?? id;

export function svelte_tests(
	options: { components?: 'terminal' | 'server' } = {},
): Plugin[] {
	return [
		{
			name: 'svarness-svelte-modules',
			enforce: 'post',
			transform(code, id) {
				const path = file_of(id);

				if (!/\.svelte\.[jt]s$/.test(path)) return;

				return {
					code: compile_svelte_module(code, path),
					map: null,
				};
			},
		},
		{
			name: 'svarness-svelte-components',
			enforce: 'pre',
			transform(_code, id) {
				const path = file_of(id);

				if (!options.components || !path.endsWith('.svelte')) return;

				const source = readFileSync(path, 'utf8');

				return {
					code:
						options.components === 'terminal'
							? compile_component(source, path)
							: compile(source, {
									filename: path,
									generate: 'server',
								}).js.code,
					map: null,
				};
			},
		},
	];
}
