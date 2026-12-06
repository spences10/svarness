import { defineConfig } from 'vite-plus';

// Installed agent tooling and the vendored lint plugin are not
// application source, so they are not linted. They are still
// formatted, so format on save works in them.
const not_owned = ['.claude/**', 'tools/oxlint/anti-slop/**'];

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
	fmt: {
		useTabs: true,
		singleQuote: true,
		printWidth: 70,
		trailingComma: 'all',
		proseWrap: 'always',
		svelte: true,
		ignorePatterns: ['bun.lock'],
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
	},
});
