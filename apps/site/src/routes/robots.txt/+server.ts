import { robots } from '#lib/server/machine-files.ts';
import type { RequestHandler } from './$types';

export const prerender = true;

const get_robots: RequestHandler = () =>
	new Response(robots(), {
		headers: { 'content-type': 'text/plain; charset=utf-8' },
	});

export { get_robots as GET };
