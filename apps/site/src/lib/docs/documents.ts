/**
 * The docs compiled by mdsvex, loaded on demand: the repository's
 * docs/*.md, never a copy.
 */
import type { Component } from 'svelte';

const doc_loaders = import.meta.glob<Component>('$repo/docs/*.md', {
	import: 'default',
});

const by_slug = new Map(
	Object.entries(doc_loaders).map(([file, load]) => [
		file.slice(file.lastIndexOf('/') + 1, -'.md'.length),
		load,
	]),
);

/** The compiled doc, to render as a component. */
export const load_doc = (slug: string) => by_slug.get(slug)?.();
