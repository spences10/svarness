import { llms_index } from '#lib/server/machine-files.ts';
import type { RequestHandler } from './$types';

export const prerender = true;

const get_index: RequestHandler = () =>
	new Response(llms_index(), {
		headers: { 'content-type': 'text/plain; charset=utf-8' },
	});

export { get_index as GET };
