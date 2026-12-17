export type PackagePolicy = {
	readonly packages: readonly string[];
	readonly runtime_agnostic?: boolean;
	readonly no_external_dependencies?: boolean;
	readonly apps?: readonly string[];
};

export const package_policy = {
	'svarness-monorepo': { packages: [] },

	'@svarness/domain': {
		packages: [],
		runtime_agnostic: true,
		no_external_dependencies: true,
	},
	'@svarness/rules': {
		packages: ['@svarness/domain'],
		runtime_agnostic: true,
		no_external_dependencies: true,
	},
	'@svarness/core': {
		packages: [
			'@svarness/domain',
			'@svarness/rules',
			'@svarness/test-support',
			'@svarness/views',
		],
		runtime_agnostic: true,
	},
	'@svarness/directives': { packages: [], runtime_agnostic: true },
	'@svarness/markdown': { packages: [], runtime_agnostic: true },
	'@svarness/sqlite': { packages: [] },
	'@svarness/http': { packages: [] },
	'@svarness/test-support': { packages: [] },
	'@svarness/views': { packages: ['@svarness/domain'] },
	'@svarness/presentation': {
		packages: [
			'@svarness/core',
			'@svarness/directives',
			'@svarness/domain',
			'@svarness/markdown',
		],
		runtime_agnostic: true,
	},
	'@svarness/ui': {
		packages: [
			'@svarness/core',
			'@svarness/directives',
			'@svarness/domain',
			'@svarness/markdown',
			'@svarness/presentation',
			'@svarness/views',
		],
		runtime_agnostic: true,
	},
	'@svarness/history': {
		packages: ['@svarness/domain', '@svarness/sqlite'],
	},
	'@svarness/settings': { packages: ['@svarness/sqlite'] },
	'@svarness/telemetry': {
		packages: ['@svarness/domain', '@svarness/sqlite'],
	},
	'@svarness/observability': {
		packages: [
			'@svarness/core',
			'@svarness/domain',
			'@svarness/sqlite',
		],
	},
	'@svarness/context': {
		packages: ['@svarness/domain', '@svarness/sqlite'],
	},
	'@svarness/local': {
		packages: [
			'@svarness/core',
			'@svarness/domain',
			'@svarness/http',
			'@svarness/test-support',
		],
	},
	'@svarness/sandbox': {
		packages: [
			'@svarness/core',
			'@svarness/domain',
			'@svarness/http',
			'@svarness/local',
			'@svarness/model',
		],
	},
	'@svarness/model': {
		packages: [
			'@svarness/core',
			'@svarness/directives',
			'@svarness/domain',
			'@svarness/http',
			'@svarness/markdown',
			'@svarness/rules',
			'@svarness/views',
		],
	},

	'@svarness/eval-case': { packages: [] },

	'@svarness/eval': {
		packages: [
			'@svarness/core',
			'@svarness/domain',
			'@svarness/eval-case',
			'@svarness/local',
			'@svarness/model',
			'@svarness/observability',
			'@svarness/sqlite',
		],
	},

	'@svarness/collaboration': {
		packages: [
			'@svarness/domain',
			'@svarness/presentation',
			'@svarness/sqlite',
			'@svarness/team',
			'@svarness/test-support',
		],
	},

	'@svarness/ask-user': {
		packages: ['@svarness/domain'],
		runtime_agnostic: true,
	},

	'@svarness/team': {
		packages: [
			'@svarness/core',
			'@svarness/domain',
			'@svarness/test-support',
		],
		runtime_agnostic: true,
	},

	'@svarness/lsp': {
		packages: ['@svarness/core', '@svarness/domain'],
	},

	'@svarness/mcp': {
		packages: ['@svarness/domain', '@svarness/model'],
	},

	'@svarness/talk': {
		packages: ['@svarness/domain', '@svarness/model'],
	},

	'@svarness/app': {
		packages: [
			'@svarness/ask-user',
			'@svarness/collaboration',
			'@svarness/context',
			'@svarness/core',
			'@svarness/domain',
			'@svarness/eval-case',
			'@svarness/history',
			'@svarness/local',
			'@svarness/markdown',
			'@svarness/mcp',
			'@svarness/model',
			'@svarness/observability',
			'@svarness/rules',
			'@svarness/sandbox',
			'@svarness/settings',
			'@svarness/sqlite',
			'@svarness/talk',
			'@svarness/team',
			'@svarness/telemetry',
			'@svarness/test-support',
			'@svarness/presentation',
		],
	},

	'@svarness/web': {
		packages: [
			'@svarness/domain',
			'@svarness/rules',
			'@svarness/presentation',
		],
	},
	'@svarness/site': {
		packages: ['@svarness/reels', '@svarness/presentation'],
		apps: ['@svarness/reels'],
	},
	'@svarness/reels': { packages: ['@svarness/presentation'] },
	svarness: {
		packages: [
			'@svarness/app',
			'@svarness/ask-user',
			'@svarness/collaboration',
			'@svarness/context',
			'@svarness/core',
			'@svarness/directives',
			'@svarness/domain',
			'@svarness/eval',
			'@svarness/local',
			'@svarness/lsp',
			'@svarness/markdown',
			'@svarness/mcp',
			'@svarness/model',
			'@svarness/observability',
			'@svarness/rules',
			'@svarness/sandbox',
			'@svarness/settings',
			'@svarness/sqlite',
			'@svarness/talk',
			'@svarness/team',
			'@svarness/test-support',
			'@svarness/ui',
			'@svarness/presentation',
			'@svarness/views',
			'@svarness/web',
		],
		apps: ['@svarness/web'],
	},
} satisfies Record<string, PackagePolicy>;

export const external_owners: readonly {
	readonly package: string | RegExp;
	readonly owners: readonly string[];
	readonly reason: string;
}[] = [
	{
		package: '@earendil-works/pi-ai',
		owners: ['@svarness/model', 'svarness'],
		reason: 'model providers are reached through @svarness/model',
	},
];

export const vendored_paths: readonly string[] = [
	'tools/oxlint/anti-slop/',
];

export const size_limits = {
	block_lines: 100,
	file_lines: 500,
	svelte_lines: 400,
} as const;

export const prefix_group_limit = 5;

export const size_exempt: readonly {
	readonly path: string;
	readonly reason: string;
}[] = [];

export const external_property_names: ReadonlySet<string> = new Set([
	'toStartWith',
	'toEndWith',
	'devDependencies',
	'optionalDependencies',
	'peerDependencies',
	'flexDirection',
	'paddingX',
	'paddingY',
	'paddingLeft',
	'marginTop',
	'marginLeft',
	'titleColor',
	'borderColor',
	'backgroundColor',
	'flexGrow',
	'flexShrink',
	'alignItems',
	'justifyContent',
	'Box',
	'Text',
	'Span',
	'Link',
	'Image',
	'Pixels',
	'Scroll',
	'Input',
	'View',
	'getSelectedText',
	'preventDefault',
	'plainText',
	'setText',
	'cursorOffset',
	'editBuffer',
	'stringIndexToCellOffset',
	'replaceText',
	'isDestroyed',
	'eventType',
	'exitCode',
	'getTransform',
	'autoStopInterval',
	'networkBlockAll',
	'domainAllowList',
	'toolboxProxyUrl',
	'errorReason',
	'textDocument',
	'contentChanges',
]);

export const effect_exempt: readonly {
	readonly path: string;
	readonly reason: string;
}[] = [
	{
		path: 'apps/web/src/client/observability/page.svelte',
		reason:
			'keeps the last report visible while the dashboard refreshes it over HTTP',
	},
	{
		path: 'apps/web/src/client/trace/page.svelte',
		reason:
			'reads the trace over the network when the conversation changes, and the selected span when it is chosen',
	},
	{
		path: 'packages/ui/src/reply.svelte',
		reason: 'feeds the growing reply text to its markdown document',
	},
	{
		path: 'packages/app/src/session-services.svelte.ts',
		reason: 'saves each completed turn, outside any component',
	},
	{
		path: 'apps/terminal/src/tab-title.svelte.ts',
		reason:
			'writes the terminal tab title, which Svelte does not track',
	},
	{
		path: 'apps/terminal/src/terminal-background.svelte.ts',
		reason:
			'updates the terminal emulator background as the theme changes',
	},
	{
		path: 'packages/app/src/usage-source.svelte.ts',
		reason:
			'pushes a fresh usage reading to the widget emitter each time a turn settles; emitting is a side effect, not derived state',
	},
];

export const prefix_group_exempt: readonly {
	readonly directory: string;
	readonly prefix: string;
	readonly reason: string;
}[] = [
	{
		directory: 'packages/ui/src',
		prefix: 'view',
		reason:
			'the view-*.svelte files are public exports that model-written views import by name',
	},
];
