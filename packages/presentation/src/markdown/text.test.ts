import { MarkdownDocument, MarkdownNode } from '@svarness/markdown';
import { expect, test } from 'vite-plus/test';
import { markup_colors, themes } from '../theme/palettes.ts';
import { cell_pieces } from './cells.ts';
import { fit_widths, link_target } from './text.ts';

function link(source: string): MarkdownNode {
	const [paragraph] = MarkdownDocument.parse(source).blocks;
	const node = paragraph.children[0];

	if (!(node instanceof MarkdownNode) || node.kind !== 'link')
		throw new Error('Expected a Markdown link.');

	return node;
}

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

test('cell text includes the link target and the selected badge decoration', () => {
	const [paragraph] = MarkdownDocument.parse(
		'a [b](https://x.y) `c` :status[Done](kind=success)',
	).blocks;

	const colors = {
		...themes[0],
		...markup_colors(themes[0]),
		badge_style: 'quiet',
	};

	const pieces = cell_pieces(
		paragraph.children,
		paragraph,
		colors,
		resolve,
	);

	expect(pieces.map((piece) => piece.text).join('')).toBe(
		'a b (https://x.y) c ✓ Done',
	);
});

test('cell references keep punctuation, URLs and explicit link targets intact', () => {
	const [paragraph] = MarkdownDocument.parse(
		'See (src/a.ts:7), `b.md:9`, [c.md:2](other.md) and `https://x.y:8080`.',
	).blocks;

	const colors = { ...themes[0], ...markup_colors(themes[0]) };

	const pieces = cell_pieces(
		paragraph.children,
		paragraph,
		colors,
		(href) => 'file:///work/' + href,
	);

	expect(
		pieces
			.filter((p) => p.style.href)
			.map((p) => [p.text, p.style.href]),
	).toEqual([
		['src/a.ts:7', 'file:///work/src/a.ts:7'],
		['b.md:9', 'file:///work/b.md:9'],
		['c.md:2', 'file:///work/other.md'],
	]);
});

test('fit_widths shrinks the widest column first and stops at the minimum', () => {
	expect(fit_widths([10, 4], 40)).toEqual([10, 4]);
	expect(fit_widths([30, 10], 30)).toEqual([13, 10]);
	expect(fit_widths([5, 5], 10)).toEqual([3, 3]);
});
