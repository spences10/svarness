/**
 * The docs: the repository's docs/*.md, read where they are. Server
 * only, so their text is in no browser bundle but the search file's.
 */
import { doc_groups } from '#lib/docs/groups.ts';
import {
	docs_linked_from,
	has_description,
} from '#lib/docs/links.ts';
import type { DocSection } from '#lib/docs/search.ts';
import type {
	DocGroup,
	DocHeading,
	DocLink,
} from '#lib/docs/types.ts';
import type { DocumentText } from 'mdsvex';
import * as v from 'valibot';

const metadata_files = import.meta.glob('$repo/docs/*.md', {
	query: '?metadata',
	import: 'metadata',
	eager: true,
});

const text_files = import.meta.glob<DocumentText>('$repo/docs/*.md', {
	query: '?text',
	import: 'default',
	eager: true,
});

const markdown_files = import.meta.glob<string>('$repo/docs/*.md', {
	query: '?raw',
	import: 'default',
	eager: true,
});

/** `queue` from `.../docs/queue.md`. */
export const slug_of = (file: string) =>
	file.slice(file.lastIndexOf('/') + 1, -'.md'.length);

const by_slug = <T>(files: Record<string, T>) =>
	new Map(
		Object.entries(files).map(([file, value]) => [
			slug_of(file),
			value,
		]),
	);

const sources = by_slug(markdown_files);
const texts = by_slug(text_files);

/** A doc's markdown, front matter included, or undefined. */
export const doc_source = (slug: string) => sources.get(slug);

const front_matter_schema = v.object({
	title: v.pipe(v.string(), v.minLength(1)),
	description: v.optional(v.string()),
});

/**
 * Every doc in docs/ with a description, by slug. A page without one
 * is a contributor note (docs/releases.md) and is not published.
 */
const doc_meta = new Map(
	[...by_slug(metadata_files)].flatMap(([slug, metadata]) => {
		const result = v.safeParse(front_matter_schema, metadata);

		if (!result.success)
			throw new Error(
				`docs/${slug}.md: front matter ${v.summarize(result.issues)}`,
			);
		const { title, description } = result.output;

		return description?.trim()
			? [[slug, { slug, title, description: description.trim() }]]
			: [];
	}),
);

export const find_doc = (slug: string) => doc_meta.get(slug);

/** The slug of every published doc, grouped or not. */
export const doc_slugs: readonly string[] = [...doc_meta.keys()];

/** The same set, as the vite config finds it from the files. */
export const published_slugs = new Set(
	[...sources].flatMap(([slug, source]) =>
		has_description(source) ? [slug] : [],
	),
);

/** Every doc, in the order of its group. */
export const docs: readonly DocLink[] = doc_groups.flatMap(
	({ slugs }) => slugs.flatMap((slug) => find_doc(slug) ?? []),
);

/** The docs as the sidebar lists them. */
export const doc_menu: readonly DocGroup[] = doc_groups.map(
	({ title, slugs }) => ({
		title,
		docs: slugs.flatMap((slug) => find_doc(slug) ?? []),
	}),
);

const sections_of = (slug: string) => texts.get(slug)?.sections ?? [];

/** The headings under a doc's title that "On this page" lists. */
export const doc_headings = (slug: string): DocHeading[] =>
	sections_of(slug).flatMap(({ id, heading, depth }) =>
		id && (depth === 2 || depth === 3)
			? [{ id, text: heading, depth }]
			: [],
	);

/** The docs a doc links to. */
export const doc_targets = (slug: string) =>
	docs_linked_from(doc_source(slug) ?? '', slug);

/** Every section of every doc, for searching. */
export const doc_sections: readonly DocSection[] = docs.flatMap(
	({ slug, title, description }) =>
		sections_of(slug).map((section) => ({
			slug,
			title,
			description,
			// A doc's own title is its start, not a place in it.
			id: section.depth > 1 ? (section.id ?? '') : '',
			heading: section.depth > 1 ? section.heading : '',
			text: section.text,
		})),
);
