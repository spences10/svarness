/**
 * What mdsvex renders in place of an element in every doc: each export
 * is named after its element.
 */
export { default as pre } from './components/code-fence.svelte';

export { default as a } from './components/document-link.svelte';

export * as directives from './markdown-directives.ts';
