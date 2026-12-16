import type { Component } from 'svelte';

const documents = import.meta.glob<Component>('$repo/docs/*.md', {
	import: 'default',
});

const by_slug = new Map(
	Object.entries(documents).map(([file, load]) => [
		file.slice(file.lastIndexOf('/') + 1, -'.md'.length),
		load,
	]),
);

export const load_doc = (slug: string) => by_slug.get(slug)?.();
