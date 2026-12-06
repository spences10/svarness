import {
	MarkdownDocument,
	type MarkdownNode,
} from '@svarness/markdown';
import { expect, test } from 'bun:test';
import {
	clip_unbroken,
	link_href,
	link_target,
	set_link_root,
	wrap_text,
	wrapped_row_lines,
} from './markdown-text';

function link(source: string): MarkdownNode {
	// SAFETY: the sources below are one paragraph that starts with a link.
	const paragraph = MarkdownDocument.parse(source).root
		.children[0] as MarkdownNode;

	// SAFETY: as above, the paragraph's first child is the link node.
	return paragraph.children[0] as MarkdownNode;
}

test('relative and workspace links become absolute file URLs, other schemes stay', () => {
	set_link_root('/work/project');
	expect(link_href(link('[a](README.md)'))).toBe(
		'file:///work/project/README.md',
	);
	expect(link_href(link('[a](docs/a%20b.md#c)'))).toBe(
		'file:///work/project/docs/a%20b.md',
	);
	expect(link_href(link('[a](/work/project/x.ts)'))).toBe(
		'file:///work/project/x.ts',
	);
	expect(link_href(link('[a](https://x.y/z)'))).toBe('https://x.y/z');
	expect(link_href(link('[a](#top)'))).toBe('');
});

test('a file link shows no path suffix, a web link keeps its target', () => {
	set_link_root('/work/project');
	expect(link_target(link('[README](README.md)'))).toBe('');
	expect(link_target(link('[site](https://x.y/z)'))).toBe(
		'https://x.y/z',
	);
});

test('wrap_text breaks at spaces and splits words longer than the column', () => {
	expect(wrap_text('green inside brown', 8)).toEqual([
		'green',
		'inside',
		'brown',
	]);
	expect(wrap_text('abcdefghij', 4)).toEqual(['abcd', 'efgh', 'ij']);
	expect(wrap_text('', 4)).toEqual(['']);
});

test('wrapped_row_lines pads every line to the column widths', () => {
	expect(wrapped_row_lines(['kiwi', 'a b c d'], [4, 3])).toEqual([
		'│ kiwi │ a b │',
		'│      │ c d │',
	]);
});

test('clip_unbroken cuts only long lines without spaces', () => {
	expect(clip_unbroken('+ ' + 'x'.repeat(30), 10)).toBe('+ xxxxxxx…');
	expect(clip_unbroken('+ short', 10)).toBe('+ short');
	expect(clip_unbroken('+ a b ' + 'x'.repeat(30), 10)).toBe(
		'+ a b ' + 'x'.repeat(30),
	);
});
