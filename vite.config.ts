import { defineConfig } from 'vite-plus';

export default defineConfig({
	fmt: {
		useTabs: true,
		singleQuote: true,
		printWidth: 70,
		trailingComma: 'all',
		proseWrap: 'always',
		svelte: true,
		ignorePatterns: ['pnpm-lock.yaml'],
	},
	lint: {
		options: {
			typeAware: true,
			typeCheck: true,
		},
	},
});
