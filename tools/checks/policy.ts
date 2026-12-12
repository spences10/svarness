/**
 * Package boundaries, enforced by `pnpm run check:boundaries`.
 *
 * Every package must appear here. `packages` lists the svarness
 * packages it may depend on and import; anything else is a violation.
 * Add a package by giving it a policy, and widen a policy only when the
 * dependency direction is intended.
 */
export type PackagePolicy = {
	/** svarness packages this one may depend on and import. */
	readonly packages: readonly string[];
	/** No runtime built-ins outside tests: the code must run anywhere. */
	readonly runtime_agnostic?: boolean;
	/** Apps whose public exports it may import. No other app is an API. */
	readonly apps?: readonly string[];
};

export const package_policy = {
	// Repository tooling (tools/, root *.config.ts).
	'svarness-monorepo': { packages: [] },

	// Conversation state, messages and tools. Only the view source
	// types come from elsewhere.
	'@svarness/core': {
		packages: ['@svarness/test-support', '@svarness/views'],
		runtime_agnostic: true,
	},
	// Directive parsing for markdown, no dependencies.
	'@svarness/directives': { packages: [], runtime_agnostic: true },
	// Markdown parsing and documents, no dependencies.
	'@svarness/markdown': { packages: [], runtime_agnostic: true },
	// SQLite access over node:sqlite.
	'@svarness/sqlite': { packages: [] },
	// Requests over node:http: a Unix socket, a proxy, no timeouts.
	'@svarness/http': { packages: [] },
	// Wait helpers for tests; imported by test files only.
	'@svarness/test-support': { packages: [] },
	// Model-written view source and its validation. Reads files, so it
	// is not runtime-agnostic.
	'@svarness/views': { packages: [] },
	// Rendering helpers shared by the terminal and the browser.
	'@svarness/view': {
		packages: [
			'@svarness/core',
			'@svarness/directives',
			'@svarness/markdown',
		],
		runtime_agnostic: true,
	},
	// Svelte components shared by both renderers.
	'@svarness/ui': {
		packages: [
			'@svarness/core',
			'@svarness/directives',
			'@svarness/markdown',
			'@svarness/view',
			'@svarness/views',
		],
		runtime_agnostic: true,
	},
	// Persistence over @svarness/sqlite.
	'@svarness/history': {
		packages: ['@svarness/core', '@svarness/sqlite'],
	},
	'@svarness/settings': { packages: ['@svarness/sqlite'] },
	'@svarness/telemetry': {
		packages: ['@svarness/core', '@svarness/sqlite'],
	},
	'@svarness/observability': {
		packages: ['@svarness/core', '@svarness/sqlite'],
	},
	'@svarness/context': {
		packages: ['@svarness/core', '@svarness/sqlite'],
	},
	'@svarness/workspace-host': { packages: [] },
	// Tools that run on the user's machine.
	'@svarness/local': {
		packages: [
			'@svarness/core',
			'@svarness/http',
			'@svarness/test-support',
			'@svarness/workspace-host',
		],
	},
	// An agent's tools in a provider's sandbox: the provider contract,
	// the ports a Conversation takes, and the repository in and out.
	// Its keys file follows @svarness/model's credential-file rules.
	'@svarness/sandbox': {
		packages: [
			'@svarness/core',
			'@svarness/http',
			'@svarness/local',
			'@svarness/model',
			'@svarness/workspace-host',
		],
	},
	// The model loop: providers, login and widget tools.
	'@svarness/model': {
		packages: [
			'@svarness/core',
			'@svarness/directives',
			'@svarness/http',
			'@svarness/markdown',
			'@svarness/views',
			'@svarness/workspace-host',
		],
	},

	// The eval case format (`case.json`) and the writing of a case from
	// a session: no runner, so the app can use it.
	'@svarness/eval-case': { packages: ['@svarness/workspace-host'] },

	// Evals for harness changes: runs the real loop headless against
	// fixture repos or commits. The published app includes `svarness
	// eval run|compare` (src/command.ts); `improve` is repository-only.
	'@svarness/eval': {
		packages: [
			'@svarness/core',
			'@svarness/eval-case',
			'@svarness/local',
			'@svarness/model',
			'@svarness/observability',
			'@svarness/sqlite',
			'@svarness/workspace-host',
		],
	},

	// The ask_user tool: the question the model waits on and its socket.
	'@svarness/ask-user': {
		packages: ['@svarness/core'],
		runtime_agnostic: true,
	},

	// Agents: each one a conversation built from the parent's ports.
	'@svarness/team': {
		packages: ['@svarness/core', '@svarness/test-support'],
		runtime_agnostic: true,
	},

	// Language-server client, and the tools and report built on it.
	'@svarness/lsp': {
		packages: ['@svarness/core', '@svarness/workspace-host'],
	},

	// MCP client: config files, connections, and the tools built on them.
	// Its sign-ins file follows @svarness/model's credential-file rules.
	'@svarness/mcp': {
		packages: ['@svarness/core', '@svarness/model'],
	},

	// Voice input: speech-provider adapters, their keys and the recorder.
	'@svarness/talk': {
		packages: ['@svarness/model'],
	},

	// What the app does, with no renderer: settings, commands, status and
	// session handling that the terminal draws and the browser twin calls.
	'@svarness/app': {
		packages: [
			'@svarness/ask-user',
			'@svarness/context',
			'@svarness/core',
			'@svarness/eval-case',
			'@svarness/history',
			'@svarness/local',
			'@svarness/markdown',
			'@svarness/mcp',
			'@svarness/model',
			'@svarness/observability',
			'@svarness/sandbox',
			'@svarness/settings',
			'@svarness/sqlite',
			'@svarness/team',
			'@svarness/talk',
			'@svarness/telemetry',
			'@svarness/test-support',
			'@svarness/view',
			'@svarness/workspace-host',
		],
	},

	// Apps stay thin: they wire packages together.
	// The browser twin of the terminal, started by the terminal.
	'@svarness/web': {
		packages: [
			'@svarness/ask-user',
			'@svarness/core',
			'@svarness/directives',
			'@svarness/markdown',
			'@svarness/talk',
			'@svarness/ui',
			'@svarness/view',
			'@svarness/views',
		],
	},
	// svarness.com: the landing page and the docs, built ahead as
	// static files. Reads the themes and text bars from @svarness/view.
	'@svarness/site': {
		packages: ['@svarness/reels', '@svarness/view'],
		apps: ['@svarness/reels'],
	},
	// The site's live reels: the browser twin's client, played by a
	// script against a fake server (apps/reels/README.md).
	'@svarness/reels': {
		packages: ['@svarness/core', '@svarness/view', '@svarness/web'],
		apps: ['@svarness/web'],
	},
	// The published terminal app.
	svarness: {
		packages: [
			'@svarness/app',
			'@svarness/ask-user',
			'@svarness/context',
			'@svarness/core',
			'@svarness/directives',
			'@svarness/eval',
			'@svarness/history',
			'@svarness/local',
			'@svarness/lsp',
			'@svarness/markdown',
			'@svarness/mcp',
			'@svarness/model',
			'@svarness/observability',
			'@svarness/sandbox',
			'@svarness/settings',
			'@svarness/sqlite',
			'@svarness/talk',
			'@svarness/team',
			'@svarness/telemetry',
			'@svarness/test-support',
			'@svarness/ui',
			'@svarness/view',
			'@svarness/views',
			'@svarness/web',
		],
		apps: ['@svarness/web'],
	},
} satisfies Record<string, PackagePolicy>;

/**
 * Third-party packages that belong to one layer. Only the listed
 * packages may depend on or import them; everyone else goes through
 * that layer's public API.
 */
export const external_owners: readonly {
	readonly package: string | RegExp;
	readonly owners: readonly string[];
	readonly reason: string;
}[] = [
	{
		package: /^@earendil-works\/pi-(ai|coding-agent)$/,
		owners: ['@svarness/model', 'svarness'],
		reason: 'model providers are reached through @svarness/model',
	},
];

/**
 * Code copied from upstream projects and kept close to its source so
 * it can be compared and updated. The snake_case naming check skips
 * these directories; every other check still applies.
 */
export const vendored_paths: readonly string[] = [
	// Oxlint rules copied from github.com/dmmulroy/anti-slop
	'tools/oxlint/anti-slop/',
];

/**
 * How long code may get before it has to be split. Existing code over
 * a limit is recorded in `tools/checks/size-baseline.json` and may
 * only shrink. Vendored code and test files are not measured.
 */
export const size_limits = {
	/** A function, or a top-level try, if, loop or block. */
	block_lines: 100,
	/** A `.ts` or `.js` file. */
	file_lines: 500,
	/** A Svelte component: script and markup together. */
	svelte_lines: 400,
} as const;

/**
 * How many files in one folder may share a first word
 * (`sandbox-types`, `sandbox-files`, ...) before they must become a
 * folder: this many is one too many.
 */
export const prefix_group_limit = 5;

/**
 * Files with no file-length limit, because they are one table of data
 * that is read as a list. Their functions are still measured.
 */
export const size_exempt: readonly {
	readonly path: string;
	readonly reason: string;
}[] = [];

/**
 * Property names owned types must mirror from external contracts, so
 * the snake_case naming check allows them. Add a key only when an
 * external API requires it.
 */
export const external_property_names: ReadonlySet<string> = new Set([
	// matchers added to Vitest's expect (tools/vitest/matchers.ts)
	'toStartWith',
	'toEndWith',
	// package.json manifest keys
	'devDependencies',
	'optionalDependencies',
	'peerDependencies',
	// opentui's box and text props (packages/ui/src/primitives.ts)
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
	// The page's KeyboardEvent (packages/view/src/keys.ts)
	'ctrlKey',
	'shiftKey',
	'altKey',
	'metaKey',
	// The component names a view's template uses as tags
	// (packages/ui/src/primitives.ts)
	'Box',
	'Text',
	'Span',
	'Link',
	'Image',
	'Pixels',
	'Scroll',
	'Input',
	'View',
	// opentui's selection and key event (apps/terminal/src/app.svelte)
	'getSelectedText',
	'preventDefault',
	// opentui's textarea edit buffer (packages/app/src/composer.ts and
	// packages/app/src/status.ts)
	'plainText',
	'setText',
	'cursorOffset',
	'editBuffer',
	'stringIndexToCellOffset',
	'replaceText',
	'isDestroyed',
	// opentui's key event (apps/terminal/src/extensions/talk/dictation.svelte.ts)
	'eventType',
	// The process result of a command (packages/core/src/contracts.ts)
	'exitCode',
	// opentype.js 2's variable font API (scripts/logo-kit.ts)
	'getTransform',
	// Daytona's REST API (packages/sandbox/src/providers/daytona/)
	'autoStopInterval',
	'networkBlockAll',
	'domainAllowList',
	'toolboxProxyUrl',
	'errorReason',
	// The Language Server Protocol's message keys, read in
	// packages/lsp/src/fake-server.ts
	'textDocument',
	'contentChanges',
	// The EventSource the reels stage stands in for
	// (apps/reels/src/stage/fake-server.ts)
	'CONNECTING',
	'OPEN',
	'CLOSED',
	'readyState',
	'addEventListener',
]);

/**
 * Svelte files that still create a `$effect`, which runes.ts forbids.
 * Existing effects are listed so the check passes today; remove a file
 * from this list when its effect becomes a derived value, a handler or
 * an attachment. Do not add files.
 */
export const effect_exempt: readonly {
	readonly path: string;
	readonly reason: string;
}[] = [
	{
		path: 'apps/web/src/client/app.svelte',
		reason: 'applies the theme to the document element',
	},
	{
		path: 'apps/web/src/client/usage-page.svelte',
		reason: 'reloads usage when the conversation changes',
	},
	{
		path: 'apps/web/src/client/trace/page.svelte',
		reason:
			'reads the trace over the network when the conversation changes, and the selected span when it is chosen',
	},
	{
		path: 'apps/web/src/client/directives/view-frame.svelte',
		reason:
			'loads the view bundle, and posts data and theme to its frame',
	},
	{
		path: 'apps/web/src/events.svelte.ts',
		reason:
			'watches the conversation outside any component and schedules a push to the browser',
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
		path: 'packages/app/src/usage-source.svelte.ts',
		reason:
			'pushes a fresh usage reading to the widget emitter each time a turn settles; emitting is a side effect, not derived state',
	},
	{
		path: 'packages/ui/src/usage.svelte',
		reason:
			'keeps the last value on screen while a refresh is pending',
	},
];

/**
 * Buttons kept in the browser composer or an extension's page half
 * (tools/checks/buttons.ts), each with why no key does the same.
 */
export const composer_button_exempt: readonly {
	readonly path: string;
	readonly reason: string;
}[] = [
	{
		path: 'apps/web/src/client/composer.svelte',
		reason:
			"the × on an attached image's thumbnail; deleting its [Image #n] from the draft also removes it, so this one is under review",
	},
];

/**
 * Folders where files sharing a first word stay together, with the
 * reason, because moving them would change a public name.
 */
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
