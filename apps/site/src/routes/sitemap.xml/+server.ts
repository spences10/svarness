import { sitemap } from '#lib/server/machine-files.ts';
import type { RequestHandler } from './$types';

export const prerender = true;

const get_sitemap: RequestHandler = () =>
	new Response(sitemap(), {
		headers: { 'content-type': 'application/xml; charset=utf-8' },
	});

export { get_sitemap as GET };
