import { WireEmitter } from '@mdsvex/parse';
import { describe, expect, test, vi } from 'vite-plus/test';
import { join } from 'node:path';
import {
	inline_plain,
	inline_role,
	MarkdownDocument,
	plain_text,
	to_plain,
	type MarkdownNode,
} from './index.ts';
import { readFile } from 'node:fs/promises';

const sample = [
	'# Title 🐧 é',
	'',
	'Some _emphasis_, *strong*, `code`, ~~gone~~ and a [link](https://x.y "t").',
	'',
	'- [x] done',
	'- [ ] todo with a {b} brace',
	'',
	'1. one',
	'2. two',
	'',
	'> quoted _text_',
	'',
	'```ts',
	'const a = 1;',
	'```',
	'',
	'| a | b |',
	'|:--|--:|',
	'| 1 | 🐧 |',
	'',
	'---',
	'',
	'<span>stray *html',
	'',
	'tail _unclosed',
	'',
].join('\n');

function stream(source: string, size: (i: number) => number) {
	const doc = new MarkdownDocument();
	let at = 0;

	for (let i = 0; at < source.length; i++) {
		const n = size(i);
		doc.feed(source.slice(at, at + n));
		at += n;
	}

	doc.finish();

	return doc;
}

describe('MarkdownDocument', () => {
	const expected = to_plain(MarkdownDocument.parse(sample).root);

	test('streams in 1-char chunks like parse()', () => {
		expect(to_plain(stream(sample, () => 1).root)).toEqual(expected);
	});

	test('streams in random chunk sizes like parse()', () => {
		let seed = 7;

		const rand = () =>
			(seed = (seed * 1103515245 + 12345) & 0x7fffffff);

		for (let round = 0; round < 25; round++) {
			const doc = stream(sample, () => 1 + (rand() % 9));
			expect(to_plain(doc.root)).toEqual(expected);
		}
	});

	test('chunks that split an emoji surrogate pair are joined', () => {
		const text = 'a 🐧 b\n';
		const doc = new MarkdownDocument();
		doc.feed('a \ud83d');
		doc.feed('\udc27 b\n');
		doc.finish();
		expect(plain_text(doc.blocks[0])).toBe('a 🐧 b');
		expect(to_plain(doc.root)).toEqual(
			to_plain(MarkdownDocument.parse(text).root),
		);
	});

	test('node objects stay the same while text streams in', () => {
		const doc = new MarkdownDocument();
		doc.feed('# He');
		const heading = doc.blocks[0];
		expect(heading.kind).toBe('heading');
		expect(heading.extra).toBe(1);
		expect(heading.closed).toBe(false);
		doc.feed('llo\n\nbody');
		expect(doc.blocks[0]).toBe(heading);
		expect(heading.children).toEqual(['Hello']);
		expect(heading.closed).toBe(true);
		doc.finish();
		expect(doc.blocks[0]).toBe(heading);
		expect(doc.blocks[1].closed).toBe(true);
	});

	test('a revoked delimiter becomes literal text', () => {
		const doc = new MarkdownDocument();
		doc.feed('a _not closed');
		const paragraph = doc.blocks[0];
		expect(
			paragraph.children.some((c) => typeof c !== 'string'),
		).toBe(true);
		doc.finish();
		expect(doc.blocks[0]).toBe(paragraph);
		expect(paragraph.children).toEqual(['a _not closed']);
	});

	test('tight list paragraphs are revoked into the item', () => {
		const doc = MarkdownDocument.parse('- one\n- two\n');
		const list = doc.blocks[0];
		expect(list.attrs.tight).toBe(true);

		const item = list.children.find(
			(c) => typeof c !== 'string' && c.kind === 'list_item',
		) as MarkdownNode;

		expect(item.children).toEqual(['one']);
	});

	test('tables keep alignments, header, rows and cells', () => {
		const doc = MarkdownDocument.parse(
			'| a | b |\n|:-|-:|\n| 1 | 2 |\n',
		);

		const table = doc.blocks[0];
		expect(table.kind).toBe('table');
		expect(table.attrs.alignments).toEqual(['left', 'right']);
		const plain = to_plain(table);
		expect(
			plain.children.map((c) => (c as { kind: string }).kind),
		).toEqual(['table_header', 'table_row']);

		const row = plain.children[1] as {
			children: { children: string[] }[];
		};

		expect(row.children.map((c) => c.children)).toEqual([
			['1'],
			['2'],
		]);
	});

	test('directives keep name and args', () => {
		const doc = MarkdownDocument.parse(
			'::leaf(x="y")\n\n:::box(a="1", b="two")\ninner\n:::\n',
		);

		const [leaf, box] = doc.blocks;
		expect(leaf.kind).toBe('directive_leaf');
		expect(leaf.attrs.name).toBe('leaf');
		expect(to_plain(leaf).attrs.args).toEqual({ x: 'y' });
		expect(box.kind).toBe('directive_container');
		expect(box.attrs.name).toBe('box');
		expect(to_plain(box).attrs.args).toEqual({ a: '1', b: 'two' });
	});

	test('an unclosed html element becomes a paragraph', () => {
		for (const size of [1, 100]) {
			const doc = stream('<span>a *b*\n\nc\n', () => size);
			const blocks = doc.blocks;
			expect(blocks.map((b) => b.kind)).toEqual([
				'paragraph',
				'paragraph',
			]);
			expect(plain_text(blocks[0])).toBe('<span>a b');
			expect(plain_text(blocks[1])).toBe('c');
		}
	});

	test('sync appends growth, restarts on replacement and parses a complete text', () => {
		const doc = new MarkdownDocument();
		doc.sync('# He');
		const heading = doc.blocks[0];
		doc.sync('# Hello\n\nbody');
		expect(doc.blocks[0]).toBe(heading);
		doc.sync('Other text\n');
		expect(doc.blocks[0]).not.toBe(heading);
		expect(plain_text(doc.blocks[0])).toBe('Other text');
		doc.sync('Other text\n', true);
		expect(doc.finished).toBe(true);
		const restored = new MarkdownDocument();
		restored.sync(sample, true);
		expect(to_plain(restored.root)).toEqual(expected);
		restored.sync('again', false);
		expect(restored.finished).toBe(false);
		expect(plain_text(restored.blocks[0])).toBe('again');
	});

	test('reset starts a new document', () => {
		const doc = new MarkdownDocument();
		doc.feed('# one\n\ntwo');
		doc.reset();
		expect(doc.blocks).toEqual([]);
		doc.feed('three\n');
		doc.finish();
		expect(plain_text(doc.blocks[0])).toBe('three');
	});
});

describe('rendering policy', () => {
	const role = (source: string) => {
		const paragraph = MarkdownDocument.parse(source).blocks[0];
		const outer = paragraph.children[0] as MarkdownNode;
		const inner = outer.children[0] as MarkdownNode;

		return { outer, inner };
	};

	test('**x** is one strong', () => {
		const { outer, inner } = role('**x**\n');
		expect(inline_role(outer)).toBe('strong');
		expect(inline_role(inner, outer)).toBe('transparent');
	});

	test('__x__ is one strong, _x_ stays emphasis', () => {
		const { outer, inner } = role('__x__\n');
		expect(inline_role(outer)).toBe('strong');
		expect(inline_role(inner, outer)).toBe('transparent');

		const single = MarkdownDocument.parse('_x_\n').blocks[0]
			.children[0] as MarkdownNode;

		expect(inline_role(single)).toBe('emphasis');
	});

	test('*x* is strong', () => {
		const single = MarkdownDocument.parse('*x*\n').blocks[0]
			.children[0] as MarkdownNode;

		expect(inline_role(single)).toBe('strong');
	});

	test('a {b} c displays as written', () => {
		for (const size of [1, 3, 100]) {
			const doc = stream('a {b} c\n', () => size);
			expect(plain_text(doc.blocks[0])).toBe('a {b} c');
		}

		const doc = MarkdownDocument.parse('a {b.c + 1} c {x}\n');
		expect(plain_text(doc.blocks[0])).toBe('a {b.c + 1} c {x}');
		const mustache = doc.blocks[0].children[1] as MarkdownNode;
		expect(inline_role(mustache)).toBe('literal');
	});
});

describe('inline_plain', () => {
	test('strips inline markdown to one line', () => {
		expect(inline_plain('**Writing root PACKAGES.md link**')).toBe(
			'Writing root PACKAGES.md link',
		);
		expect(inline_plain('Read `a.ts` and [docs](https://x.y)')).toBe(
			'Read a.ts and docs',
		);
	});
});

// Work per chunk is counted in wire operations, so the check does not
// depend on how fast or loaded the machine is. A document that re-parses
// or re-emits the whole text on each chunk makes the last quarter cost
// far more per chunk than the first.
test('streaming a long document in 4-character chunks does work that stays flat per chunk', async () => {
	const long_text = await readFile(
		join(import.meta.dirname, 'fixtures/long.md'),
		'utf8',
	);

	const flush = vi.spyOn(WireEmitter.prototype, 'flush');

	const batch_ops = () =>
		flush.mock.results.reduce(
			(total, result) => total + (result.value as unknown[]).length,
			0,
		);

	try {
		const doc = new MarkdownDocument();
		const per_chunk: number[] = [];

		for (let at = 0; at < long_text.length; at += 4) {
			const before = batch_ops();
			doc.feed(long_text.slice(at, at + 4));
			per_chunk.push(batch_ops() - before);
		}

		const quarter = Math.floor(per_chunk.length / 4);

		const sum = (items: number[]) =>
			items.reduce((total, n) => total + n, 0);

		const first = sum(per_chunk.slice(0, quarter));
		const last = sum(per_chunk.slice(-quarter));

		expect(first).toBeGreaterThan(0);
		expect(last / first).toBeLessThan(3);
	} finally {
		flush.mockRestore();
	}
});
