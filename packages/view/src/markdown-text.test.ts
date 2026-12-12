import {
	MarkdownDocument,
	type MarkdownNode,
} from '@svarness/markdown';
import { expect, test } from 'vite-plus/test';
import {
	fit_widths,
	link_target,
	shown_text,
	transcript_links,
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
const resolve = transcript_links(
	(href) => href,
	(path) => 'file:///work/' + path,
);

test('a file link shows no path suffix, a web link keeps its target', () => {
	const target = (source: string) =>
		link_target(link(source), resolve);

	expect(target('[README](README.md)')).toEqual({
		href: 'file:///work/README.md',
		suffix: '',
	});
	expect(target('[site](https://x.y/z)').suffix).toBe(
		' (https://x.y/z)',
	);
	expect(target('[a](#top)')).toEqual({
		href: '',
		suffix: ' (#top)',
	});
	expect(target('[https://x.y](https://x.y)').suffix).toBe('');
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
