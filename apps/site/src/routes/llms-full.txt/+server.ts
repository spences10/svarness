import { llms_full } from '#lib/server/machine-files.ts';
import type { RequestHandler } from './$types';

export const prerender = true;

const get_full: RequestHandler = () =>
	new Response(llms_full(), {
		headers: { 'content-type': 'text/plain; charset=utf-8' },
	});

export { get_full as GET };
