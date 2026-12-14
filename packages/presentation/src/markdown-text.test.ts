import {
	MarkdownDocument,
	type MarkdownNode,
} from '@svarness/markdown';
import { expect, test } from 'vite-plus/test';
import {
	fit_widths,
	link_target,
	shown_text,
} from './markdown-text.ts';

function link(source: string): MarkdownNode {
	// SAFETY: the sources below are one paragraph that starts with a link.
	// SAFETY: the source is one paragraph.
	const paragraph = MarkdownDocument.parse(source).root
		.children[0] as MarkdownNode;

	// SAFETY: as above, the paragraph's first child is the link node.
	return paragraph.children[0] as MarkdownNode;
}

// An app that opens workspace paths as files and leaves anchors alone.
const resolve = (href: string) => {
	if (/^[a-z][a-z0-9+.-]*:/i.test(href)) return href;

	return href.startsWith('#') ? '' : 'file:///work/' + href;
};

test('a file link shows no path suffix, a web link keeps its target', () => {
	expect(link_target(link('[README](README.md)'), resolve)).toBe('');
	expect(link_target(link('[site](https://x.y/z)'), resolve)).toBe(
		'https://x.y/z',
	);
	expect(link_target(link('[a](#top)'), resolve)).toBe('#top');
	expect(
		link_target(link('[https://x.y](https://x.y)'), resolve),
	).toBe('');
});

test('shown_text is what a cell draws on one line', () => {
	// SAFETY: the source is one paragraph.
	const paragraph = MarkdownDocument.parse('a [b](https://x.y) `c`')
		.root.children[0] as MarkdownNode;

	expect(
		paragraph.children
			.map((c) => shown_text(c, paragraph, resolve))
			.join(''),
	).toBe('a b (https://x.y) c');
});

test('fit_widths shrinks the widest column first and stops at the minimum', () => {
	expect(fit_widths([10, 4], 40)).toEqual([10, 4]);
	expect(fit_widths([30, 10], 30)).toEqual([13, 10]);
	expect(fit_widths([5, 5], 10)).toEqual([3, 3]);
});
