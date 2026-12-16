import { readFileSync } from 'node:fs';
import {
	compile_component,
	compile_svelte_module,
} from 'opentui-svelte/compile';
import { compile, compileModule } from 'svelte/compiler';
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

				const server =
					options.components === 'server' &&
					path.includes('/node_modules/');

				return {
					code: server
						? compileModule(code, {
								filename: path,
								generate: 'server',
							}).js.code
						: compile_svelte_module(code, path),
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
