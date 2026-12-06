import { doc_sections } from '#lib/server/docs.ts';
import type { RequestHandler } from './$types';

export const prerender = true;

/** Every section of the docs, which the search page searches. */
const get_sections: RequestHandler = () =>
	Response.json(doc_sections);

export { get_sections as GET };
