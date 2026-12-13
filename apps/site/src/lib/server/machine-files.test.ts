import { absolute_url } from '#lib/site.ts';
import { expect, it } from 'vite-plus/test';
import { sitemap } from './machine-files.ts';

it('includes the changelog in the sitemap', () => {
	expect(sitemap()).toContain(
		`<loc>${absolute_url('/changelog')}</loc>`,
	);
});
