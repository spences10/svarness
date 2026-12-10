import { defineConfig } from 'vite-plus';
import { projects } from './tools/vitest/projects.ts';

// Installed agent tooling, the vendored lint plugin and the eval case
// fixtures (files a model edits during an eval, some of them
// deliberately wrong; packages/eval/cases/**/fixture/.oxlintrc.json is
// the lint the checks use on them) are not application source, so they
// are not linted. They are still formatted, so format on save works in
// them.
const not_owned = [
	'.claude/**',
	'**/.svelte-kit/**',
	'tools/oxlint/anti-slop/**',
	'packages/eval/cases/**/fixture/**',
];

// Every rule in tools/oxlint/anti-slop, at one level.
const anti_slop = (level: 'error' | 'off') =>
	Object.fromEntries(
		[
			'no-array-filter-map',
			'no-reduce-accumulator-copy',
			'no-chained-type-assertions',
			'no-conditional-empty-object-spread',
			'no-known-value-widening',
			'no-object-parameters',
			'no-reflect-apply',
			'no-reflect-get',
			'no-runtime-typeof',
			'no-unknown-parameters',
			'no-unknown-returns',
			'no-unknown-type-aliases',
			'no-unsafe-dictionary-type',
			'no-widen-then-assert',
			'require-readable-spacing',
			'require-safety-comment-for-type-assertion',
		].map((rule) => [`anti-slop/${rule}`, level]),
	);

export default defineConfig({
	test: { projects },
	fmt: {
		useTabs: true,
		singleQuote: true,
		printWidth: 70,
		trailingComma: 'all',
		proseWrap: 'always',
		svelte: true,
		ignorePatterns: ['pnpm-lock.yaml', '**/.svelte-kit/**'],
	},
	lint: {
		ignorePatterns: not_owned,
		options: {
			typeAware: true,
			typeCheck: true,
		},
		jsPlugins: [
			{
				name: 'anti-slop',
				specifier: './tools/oxlint/anti-slop/index.ts',
			},
		],
		rules: {
			'oxc/no-accumulating-spread': 'error',
			...anti_slop('error'),
			// Length limits are in tools/checks/size.ts, which can hold
			// existing code to its current size; these two cannot.
			'max-depth': ['error', { max: 4 }],
			'max-params': ['error', { max: 6 }],
		},
		// Existing code that predates a rule. Each list names the files, so
		// the rule applies to everything else; shrink the lists, never grow
		// them.
		overrides: [
			{
				// validate.ts casts the Svelte AST it parses; store.test.ts
				// passes a deliberately invalid message to prove the store
				// rejects it.
				files: [
					'packages/history/src/store.test.ts',
					'packages/model/src/access.test.ts',
					'packages/views/src/validate.ts',
				],
				rules: { 'anti-slop/no-chained-type-assertions': 'off' },
			},
			{
				// Open dictionary or anonymous object types that hide known
				// keys. Name the type or use satisfies, then remove the file
				// from this list.
				files: [
					'apps/terminal/src/attachments.ts',
					'apps/terminal/src/session-services.test.ts',
					'apps/web/src/client/attach.ts',
					'apps/web/src/server.svelte.ts',
					'apps/web/src/views.ts',
					'packages/core/src/widget.test.ts',
					'packages/local/src/guardrails.test.ts',
					'packages/telemetry/src/index.ts',
					'packages/view/src/diff.ts',
					'packages/view/src/highlight.ts',
					'packages/view/src/theme.ts',
					'packages/views/src/validate.ts',
				],
				rules: { 'anti-slop/no-known-value-widening': 'off' },
			},
			{
				// typeof branches on untrusted input (model output, wire
				// messages, markdown nodes). Parse at the boundary, then
				// remove the file from this list.
				files: [
					'apps/terminal/src/code.svelte',
					'apps/terminal/src/markdown.svelte',
					'apps/terminal/src/reply.svelte',
					'apps/terminal/src/directives/directives.test.ts',
					'apps/terminal/src/markdown-text.ts',
					'apps/web/src/client/transcript/code.svelte',
					'apps/web/src/client/transcript/markdown.svelte',
					'apps/web/src/client/transcript/reply.svelte',
					'apps/web/src/client/primitives/style.ts',
					'apps/web/src/frame/protocol.ts',
					'apps/web/src/server.test.ts',
					'apps/web/src/wire/index.ts',
					'apps/web/src/wire/parse.ts',
					'packages/core/src/widget-port.ts',
					'packages/directives/src/specs.ts',
					'packages/directives/src/validate.ts',
					'packages/history/src/index.ts',
					'packages/local/src/codemode.ts',
					'packages/local/src/workspace-tools.ts',
					'packages/markdown/src/document.svelte.ts',
					'packages/markdown/src/document.test.ts',
					'packages/markdown/src/policy.ts',
					'packages/model/src/docs-tool.ts',
					'packages/model/src/protocol.ts',
					'packages/model/src/view-tools.ts',
					'packages/model/src/widget-tools.ts',
					'packages/model/src/workspace-tools.ts',
					'packages/ui/src/tree.svelte',
					'packages/ui/src/usage.svelte',
					'packages/ui/src/views.ts',
					'packages/view/src/directive-data.ts',
					'packages/view/src/format.ts',
					'packages/view/src/highlight.ts',
					'packages/views/src/runtime.ts',
					'packages/views/src/validate.ts',
				],
				rules: { 'anti-slop/no-runtime-typeof': 'off' },
			},
			{
				// Parameters typed unknown that are parsed inside the
				// function. Parse at the boundary, then remove the file from
				// this list.
				files: [
					'apps/terminal/src/app.svelte',
					'apps/terminal/src/login-panel.svelte',
					'apps/terminal/src/markdown.svelte',
					'apps/terminal/src/reply.svelte',
					'apps/terminal/src/directives/view-host.svelte',
					'apps/web/src/client/transcript/markdown.svelte',
					'apps/web/src/client/transcript/reply.svelte',
					'apps/web/src/frame/frame.svelte',
					'apps/web/src/frame/protocol.test.ts',
					'apps/web/src/frame/protocol.ts',
					'apps/web/src/server.svelte.ts',
					'apps/web/src/server-http.ts',
					'apps/web/src/server.test.ts',
					'apps/web/src/wire/index.ts',
					'apps/web/src/wire/parse.ts',
					'packages/core/src/conversation.svelte.ts',
					'packages/core/src/view.test.ts',
					'packages/directives/src/specs.ts',
					'packages/directives/src/validate.ts',
					'packages/local/src/codemode.ts',
					'packages/local/src/widgets.ts',
					'packages/local/src/workspace-tools.ts',
					'packages/model/src/docs-tool.test.ts',
					'packages/model/src/reasoning-summary.ts',
					'packages/model/src/workspace-tools.ts',
					'packages/ui/src/views.ts',
					'packages/view/src/format.ts',
					'packages/view/src/highlight.ts',
					'packages/views/src/runtime.ts',
					'packages/views/src/validate.ts',
				],
				rules: { 'anti-slop/no-unknown-parameters': 'off' },
			},
			{
				// Functions that return unknown for untrusted data. Return a
				// parsed type, then remove the file from this list.
				files: [
					'apps/web/src/client/context.ts',
					'packages/core/src/contracts.ts',
					'packages/local/src/codemode.ts',
					'packages/ui/src/data.ts',
				],
				rules: { 'anti-slop/no-unknown-returns': 'off' },
			},
			{
				// Dictionaries of unknown values for untrusted JSON. Give them
				// a value type, then remove the file from this list.
				files: [
					'apps/terminal/src/directives/directive.svelte',
					'apps/terminal/src/directives/directives.test.ts',
					'apps/terminal/src/views.ts',
					'apps/web/src/client/directive.svelte',
					'apps/web/src/client/components.test.ts',
					'apps/web/src/frame/protocol.ts',
					'apps/web/src/frame/runtime.ts',
					'apps/web/src/wire/index.ts',
					'apps/web/src/wire/parse.ts',
					'packages/directives/src/directives.test.ts',
					'packages/directives/src/validate.ts',
					'packages/markdown/src/document.svelte.ts',
					'packages/ui/src/views.ts',
					'packages/views/src/link.ts',
					'packages/views/src/validate.ts',
				],
				rules: { 'anti-slop/no-unsafe-dictionary-type': 'off' },
			},
			{
				// Type assertions written before the SAFETY: comment rule. Add
				// the comment where the assertion is touched, then remove the
				// file from this list.
				files: [
					'apps/terminal/src/reply.svelte',
					'apps/terminal/src/directives/directive.svelte',
					'apps/terminal/src/directives/directives.test.ts',
					'apps/terminal/src/primitives/index.ts',
					'apps/terminal/src/settings.svelte.ts',
					'apps/terminal/src/views.ts',
					'apps/terminal/src/web.test.ts',
					'apps/terminal/src/widgets/check-widget.svelte',
					'apps/terminal/src/widgets/file-widget.svelte',
					'apps/terminal/src/widgets/git-widget.svelte',
					'apps/web/src/client/directive.svelte',
					'apps/web/src/client/transcript/reply.svelte',
					'apps/web/src/client/attach.test.ts',
					'apps/web/src/client/attach.ts',
					'apps/web/src/client/directives/widget-box.svelte',
					'apps/web/src/client/primitives/index.ts',
					'apps/web/src/client/store.svelte.ts',
					'apps/web/src/frame/frame.svelte',
					'apps/web/src/frame/protocol.ts',
					'apps/web/src/frame/runtime.ts',
					'apps/web/src/wire/index.ts',
					'apps/web/src/wire/parse.ts',
					'packages/context/src/context.ts',
					'packages/core/src/images.ts',
					'packages/directives/src/validate.ts',
					'packages/history/src/index.ts',
					'packages/history/src/store.test.ts',
					'packages/local/src/check.ts',
					'packages/local/src/widgets.test.ts',
					'packages/local/src/workspace-tools.ts',
					'packages/markdown/src/document.svelte.ts',
					'packages/markdown/src/document.test.ts',
					'packages/markdown/src/emitter.ts',
					'packages/model/src/access.test.ts',
					'packages/model/src/access.ts',
					'packages/model/src/auth-file.ts',
					'packages/model/src/docs-tool.test.ts',
					'packages/model/src/protocol.test.ts',
					'packages/model/src/protocol.ts',
					'packages/model/src/widget-tools.ts',
					'packages/model/src/workspace-tools.ts',
					'packages/ui/src/usage.svelte',
					'packages/ui/src/views.ts',
					'packages/view/src/highlight.ts',
					'packages/view/src/theme.ts',
					'packages/views/src/validate.ts',
				],
				rules: {
					'anti-slop/require-safety-comment-for-type-assertion':
						'off',
				},
			},
		],
	},
});
