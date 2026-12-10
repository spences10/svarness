import { expect, test } from 'vite-plus/test';
import { link_href, set_link_root } from './link-href.ts';

test('relative and workspace links become absolute file URLs, other schemes stay', () => {
	set_link_root('/work/project');
	expect(link_href('README.md')).toBe(
		'file:///work/project/README.md',
	);
	expect(link_href('docs/a%20b.md#c')).toBe(
		'file:///work/project/docs/a%20b.md',
	);
	expect(link_href('/work/project/x.ts')).toBe(
		'file:///work/project/x.ts',
	);
	expect(link_href('https://x.y/z')).toBe('https://x.y/z');
	expect(link_href('#top')).toBe('');
});
