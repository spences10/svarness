import { expect, test } from 'vite-plus/test';
import { link_href, set_link_root } from './link-href.ts';

test('paths become workspace file URLs, schemes stay untouched', () => {
	set_link_root('/work/project');
	const base = 'file:///work/project/';

	expect(link_href('README.md')).toBe(base + 'README.md');
	expect(link_href('/work/project/x.ts')).toBe(base + 'x.ts');
	expect(link_href('docs/a b.md')).toBe(base + 'docs/a%20b.md');
	expect(link_href('docs/a%20b.md#c')).toBe(base + 'docs/a%20b.md');
	expect(link_href('100%%20%25%2520%23.md?raw')).toBe(
		base + '100%25%20%25%2520%23.md',
	);
	const url = 'https://x.y/z%20a#here';
	expect(link_href(url)).toBe(url);

	for (const href of [
		'#top',
		'//host',
		'%2e%2e/out',
		'/work/project-two/x',
	])
		expect(link_href(href)).toBe('');
});
