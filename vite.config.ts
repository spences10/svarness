import { defineConfig } from 'vite-plus';
import { projects } from './tools/vitest/projects.ts';

const standalone_extensions = 'extensions/**';

const not_owned = [
	standalone_extensions,
	'.claude/**',
	'**/.svelte-kit/**',
	'tools/oxlint/anti-slop/**',
	'packages/eval/cases/**/fixture/**',
];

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
		ignorePatterns: [
			standalone_extensions,
			'pnpm-lock.yaml',
			'**/.svelte-kit/**',
			'apps/reels/recordings/*.json',
		],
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
			'max-depth': ['error', { max: 4 }],
			'max-params': ['error', { max: 6 }],
		},
		overrides: [
			{
				files: [
					'packages/history/src/store.test.ts',
					'packages/model/src/access/access.test.ts',
				],
				rules: { 'anti-slop/no-chained-type-assertions': 'off' },
			},
			{
				files: [
					'packages/app/src/composer/attachments.ts',
					'packages/app/src/session/services.test.ts',
					'packages/core/src/widget.test.ts',
					'packages/telemetry/src/index.ts',
					'packages/presentation/src/diff.ts',
					'packages/presentation/src/highlight.ts',
					'packages/presentation/src/theme/palettes.ts',
				],
				rules: { 'anti-slop/no-known-value-widening': 'off' },
			},
			{
				files: [
					'packages/ui/src/code.svelte',
					'packages/ui/src/markdown.svelte',
					'packages/ui/src/reply/content.svelte',
					'apps/terminal/src/directives/directives.test.ts',
					'packages/presentation/src/markdown/cells.ts',
					'packages/presentation/src/markdown/text.ts',
					'packages/core/src/widget-port.ts',
					'packages/directives/src/specs.ts',
					'packages/directives/src/validate.ts',
					'packages/history/src/pins.ts',
					'packages/history/src/transcript.ts',
					'packages/local/src/codemode.ts',
					'packages/local/src/workspace/tools.ts',
					'packages/markdown/src/document.svelte.ts',
					'packages/markdown/src/document.test.ts',
					'packages/markdown/src/policy.ts',
					'packages/model/src/tools/docs.ts',
					'packages/model/src/protocol.ts',
					'packages/model/src/tools/view.ts',
					'packages/model/src/tools/widget.ts',
					'packages/model/src/tools/workspace.ts',
					'packages/ui/src/directives/tree.svelte',
					'packages/ui/src/views.ts',
					'packages/presentation/src/directive-data.ts',
					'packages/presentation/src/format.ts',
					'packages/presentation/src/highlight.ts',
					'packages/views/src/runtime.ts',
					'packages/views/src/validate/index.ts',
					// ESTree literals share a node type across strings and numbers.
					'packages/views/src/validate/expression.ts',
				],
				rules: { 'anti-slop/no-runtime-typeof': 'off' },
			},
			{
				files: [
					'apps/terminal/src/app.svelte',
					'apps/terminal/src/login-panel.svelte',
					'packages/ui/src/markdown.svelte',
					'packages/presentation/src/markdown/cells.ts',
					'packages/ui/src/reply/content.svelte',
					'apps/terminal/src/directives/view/host.svelte',
					'packages/core/src/tool-failure.ts',
					'packages/core/src/view.test.ts',
					'packages/directives/src/specs.ts',
					'packages/directives/src/validate.ts',
					'packages/local/src/codemode.ts',
					'packages/local/src/widgets.ts',
					'packages/local/src/workspace/tools.ts',
					'packages/model/src/reasoning-summary.ts',
					'packages/ui/src/views.ts',
					'packages/presentation/src/format.ts',
					'packages/presentation/src/highlight.ts',
					'packages/views/src/runtime.ts',
					'packages/views/src/validate/index.ts',
				],
				rules: { 'anti-slop/no-unknown-parameters': 'off' },
			},
			{
				files: [
					'packages/domain/src/workspace-contracts.ts',
					'packages/local/src/codemode.ts',
				],
				rules: { 'anti-slop/no-unknown-returns': 'off' },
			},
			{
				files: [
					'apps/terminal/src/directives/directives.test.ts',
					'apps/terminal/src/views.ts',
					'packages/directives/src/directives.test.ts',
					'packages/directives/src/validate.ts',
					'packages/markdown/src/document.svelte.ts',
					'packages/ui/src/views.ts',
					'packages/views/src/link.ts',
				],
				rules: { 'anti-slop/no-unsafe-dictionary-type': 'off' },
			},
			{
				files: [
					'apps/terminal/src/directives/directives.test.ts',
					'packages/app/src/settings/settings.svelte.ts',
					'apps/terminal/src/views.ts',
					'packages/context/src/context.ts',
					'packages/directives/src/validate.ts',
					'packages/history/src/store.test.ts',
					'packages/local/src/check.ts',
					'packages/local/src/widgets.test.ts',
					'packages/local/src/workspace/tools.ts',
					'packages/markdown/src/document.svelte.ts',
					'packages/markdown/src/document.test.ts',
					'packages/markdown/src/emitter.ts',
					'packages/model/src/access/access.test.ts',
					'packages/model/src/access/index.ts',
					'packages/model/src/access/auth-file.ts',
					'packages/model/src/protocol.test.ts',
					'packages/model/src/protocol.ts',
					'packages/model/src/tools/widget.ts',
					'packages/model/src/tools/workspace.ts',
					'packages/ui/src/views.ts',
					'packages/presentation/src/highlight.ts',
					'packages/presentation/src/theme/palettes.ts',
				],
				rules: {
					'anti-slop/require-safety-comment-for-type-assertion':
						'off',
				},
			},
		],
	},
});
