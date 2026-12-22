/// <reference types="mdsvex/globals" />

declare module '*.md' {
	const document: import('svelte').Component;
	export default document;
}
