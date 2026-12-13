import { theme_css } from '#lib/server/themes.ts';
import type { RequestHandler } from './$types';

export const prerender = true;

const get_themes: RequestHandler = () =>
	new Response(theme_css, {
		headers: { 'content-type': 'text/css; charset=utf-8' },
	});

export { get_themes as GET };
