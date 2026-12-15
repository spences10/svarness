// The test projects `vp test` runs (see `test.projects` in the root
// vite.config.ts): one per package that has tests, so each keeps its
// own root, setup and Node flags. apps/site is not one: SvelteKit
// writes .svelte-kit into the folder the run starts in, so its tests run
// from its own folder (`pnpm run test` does both). Run one with
// `pnpm exec vp test run --project <dir>`, for example `packages/core`.
import { fileURLToPath } from 'node:url';
import type { TestProjectInlineConfiguration } from 'vitest/config';
import { svelte_tests } from './svelte.ts';

const setup = [fileURLToPath(import.meta.resolve('./matchers.ts'))];

// OpenTUI loads its native library through `node:ffi`, and the terminal
// app's components render with its renderer, which `svelte` only
// resolves to under the `svelte-custom-renderer` condition (what
// `opentui-svelte/register` sets when the app runs).
const terminal_flags = [
	'--experimental-ffi',
	'--disable-warning=ExperimentalWarning',
	'--conditions=svelte-custom-renderer',
];

const packages = [
	'packages/app',
	'packages/ask-user',
	'packages/context',
	'packages/core',
	'packages/directives',
	'packages/eval',
	'packages/eval-case',
	'packages/history',
	'packages/http',
	'packages/local',
	'packages/markdown',
	'packages/model',
	'packages/observability',
	'packages/rules',
	'packages/settings',
	'packages/sqlite',
	'packages/telemetry',
	'packages/presentation',
	'packages/views',
	'extensions/agents',
	'extensions/lsp',
	'extensions/mcp',
	'extensions/sandbox',
	'extensions/talk',
	'apps/reels',
];

const web_project: TestProjectInlineConfiguration = {
	plugins: svelte_tests({ components: 'server' }),
	test: {
		name: 'apps/web',
		root: 'apps/web',
		server: {
			deps: {
				inline: ['bits-ui', 'layerchart', 'runed', 'svelte-toolbelt'],
			},
		},
		include: ['src/**/*.test.ts'],
		setupFiles: setup,
	},
};

const package_project = (
	dir: string,
): TestProjectInlineConfiguration => ({
	plugins: svelte_tests(),
	test: {
		name: dir,
		root: dir,
		include: ['src/**/*.test.ts'],
		setupFiles: setup,
	},
});

export const projects: TestProjectInlineConfiguration[] = [
	...packages.map(package_project),
	web_project,
	{
		plugins: svelte_tests({ components: 'terminal' }),
		resolve: { conditions: ['svelte-custom-renderer'] },
		ssr: { resolve: { conditions: ['svelte-custom-renderer'] } },
		test: {
			name: 'apps/terminal',
			root: 'apps/terminal',
			include: ['src/**/*.test.ts'],
			setupFiles: [...setup, './src/test/env.ts'],
			server: { deps: { inline: ['opentui-svelte'] } },
			pool: 'forks',
			execArgv: terminal_flags,
		},
	},
	{
		test: {
			name: 'tools/checks',
			root: 'tools/checks',
			include: ['*.test.ts'],
			setupFiles: setup,
		},
	},
];
