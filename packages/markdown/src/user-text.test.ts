import { expect, test } from 'vite-plus/test';
import {
	MarkdownDocument,
	plain_text,
	to_plain,
	user_markdown,
	type PlainNode,
} from './index.ts';

const kinds = (node: PlainNode, found = new Set<string>()) => {
	found.add(node.kind);

	for (const child of node.children)
		if (child instanceof Object) kinds(child, found);

	return found;
};

const tree = (text: string) =>
	to_plain(MarkdownDocument.parse(user_markdown(text)).root);

// What the parser reads as more than CommonMark.
const live = [
	'directive_leaf',
	'directive_container',
	'directive_inline',
	'html',
	'html_comment',
	'svelte_tag',
	'svelte_block',
	'mustache',
	'frontmatter',
	'import_statement',
];

const inert = [
	'::callout(kind=warning)',
	'::change(index=0)',
	'::widget(id=1)',
	':::details(summary=a)\nbody\n:::',
	'- ::command(index=0)',
	'> :::callout(kind=warning)',
	'1. ::view(index=0)',
	'text\n::check',
	'{#if a}\nhi\n{/if}',
	'{@html x}',
	'<script>alert(1)</script>',
	'<Foo bar={1} />',
	'<!-- note -->',
	'---\na: b\n---\nhello',
	'import x from "y"\nhello',
];

test.each(inert)('%j shows as text and starts nothing', (text) => {
	const seen = kinds(tree(text));

	expect(live.filter((k) => seen.has(k))).toEqual([]);
});

test.each(inert)('%j keeps every word it had', (text) => {
	const doc = MarkdownDocument.parse(user_markdown(text));
	const shown = plain_text(doc.root).replace(/\s+/g, '');

	// `---` pairs read as a rule, so only the words are compared.
	for (const word of text.match(/[A-Za-z_]{3,}/g) ?? [])
		expect(shown).toContain(word);
});

test('a directive in a code fence or a code span is left as it was', () => {
	const text = '```\n::callout(kind=warning)\n{a}\n```\n\n`{a} <b>`';

	expect(user_markdown(text)).toBe(text);
});

test('a longer fence is not closed by a shorter one', () => {
	const text = '````\n```\n::callout(kind=warning)\n````';

	expect(user_markdown(text)).toBe(text);
});

test('plain prose, a link and an autolink are left as they were', () => {
	const text =
		'Fix the *bug* in [the docs](https://x.y), see <https://x.y>.';

	expect(user_markdown(text)).toBe(text);
});

test('a brace or bracket already escaped is not escaped twice', () => {
	expect(user_markdown('a \\{b} c')).toBe('a \\{b} c');
	expect(user_markdown('a {b} c')).toBe('a \\{b} c');
});

test('inline code, a fence and a list parse; single newlines become soft breaks', () => {
	const seen = kinds(
		tree('one\ntwo\n\n- a\n- b\n\nuse `x`\n\n```ts\nlet a;\n```'),
	);

	for (const kind of [
		'soft_break',
		'list',
		'code_span',
		'code_fence',
	])
		expect(seen).toContain(kind);
});
