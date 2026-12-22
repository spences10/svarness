import { absolute_url } from '#lib/site.ts';
import { expect, it } from 'vite-plus/test';
import { sitemap } from './machine-files.ts';

it.each([
	'/changelog',
	'/about',
	'/security',
	'/security/inventory',
	'/extensions',
	'/docs/observability',
])('includes %s in the sitemap', (path) => {
	expect(sitemap()).toContain(`<loc>${absolute_url(path)}</loc>`);
});
