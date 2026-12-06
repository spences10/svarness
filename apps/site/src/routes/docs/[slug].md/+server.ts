import { docs } from '#lib/server/docs.ts';
import {
	doc_markdown,
	markdown_headers,
} from '#lib/server/markdown.ts';
import { error } from '@sveltejs/kit';
import type { EntryGenerator, RequestHandler } from './$types';

export const prerender = true;

export const entries: EntryGenerator = () =>
	docs.map(({ slug }) => ({ slug }));

/** A doc as markdown, for a reader that is a program. */
const get_doc: RequestHandler = ({ params }) => {
	const markdown = doc_markdown(params.slug);

	if (markdown === undefined) error(404);

	return new Response(markdown, { headers: markdown_headers });
};

export { get_doc as GET };
