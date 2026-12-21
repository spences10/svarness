import { MarkdownNode, plain_text } from '@svarness/markdown';
import { expect, test } from 'vite-plus/test';
import { cap_message, user_markdown } from './user-message.ts';

function nodes(root: MarkdownNode): MarkdownNode[] {
	return [
		root,
		...root.children.flatMap((child) =>
			child instanceof MarkdownNode ? nodes(child) : [],
		),
	];
}

test.each([
	'::widget(id=1)',
	'\t::widget(id=1)',
	'    ::command(id=1)',
	'    :::callout(kind=warning)\n    body\n    :::',
	'::change(index=0)',
	'::view(index=0)',
	':::details(summary="one two")\n*body*\n::widget(id=1)\n:::',
	':::callout(kind=warning)\nunclosed',
	'a :file[link](path="a b.ts") and :key[Ctrl+K]',
	'std::vec[0] and x:y[1] and a :b[c] d',
	'import x from "y"',
	'import {\n  a,\n  b,\n} from "y"',
	'[1]: http://a.com',
	'[^note]: text',
	'{#if a}hi{/if} <b>x</b> <!-- c --> <Foo bar={1} />',
	'---\na: b\n---',
])('user source stays visible without components: %j', (source) => {
	const root = user_markdown(source);

	expect(plain_text(root)).toBe(source);
	expect(
		nodes(root).some((n) => n.kind.startsWith('directive_')),
	).toBe(false);
});

test('nested components are literal in quotes, lists and tables', () => {
	const root = user_markdown(
		'> ::usage(scope=session)\n\n- ::widget(id=1)\n\n| A |\n|---|\n| :key[Ctrl+K] |',
	);

	expect(
		nodes(root)
			.filter((n) => n.kind.startsWith('literal'))
			.map(plain_text),
	).toEqual([
		'::usage(scope=session)',
		'::widget(id=1)',
		':key[Ctrl+K]',
	]);
});

test('code keeps delimiters inside longer runs, and an unclosed fence runs to the end', () => {
	const root = user_markdown(
		'use ``x ` y``\n````md\n```\nx\n```\n````\n```\n::widget(id=1)',
	);

	expect(
		nodes(root)
			.filter((n) => n.kind.startsWith('code_'))
			.map(plain_text),
	).toEqual(['x ` y', '```\nx\n```', '::widget(id=1)']);
});

test('CRLF breaks lines and a lone carriage return is a visible mark', () => {
	expect(cap_message('a\rb\r\nc\r\r', Infinity)).toEqual({
		head: 'a␍b\nc␍␍',
		rest: '',
		hidden: 0,
	});
});

test('a 10,000 line paste splits and caps quickly', () => {
	const lines = Array.from(
		{ length: 10_000 },
		(_, i) => `line ${i} with \`code\` and {braces}`,
	);

	lines.splice(5000, 0, '```ts', 'let a = 1;', '```');

	const start = performance.now();
	const { head, hidden } = cap_message(lines.join('\n'), 12);

	expect(performance.now() - start).toBeLessThan(500);
	expect(hidden).toBe(10_001 - 12);
	expect(head).toBe(lines.slice(0, 12).join('\n'));
});

test('a message within the cap is not cut, excluding the fence delimiters', () => {
	const text = 'a\n```ts\nb\n```\nc';

	expect(cap_message(text, 3)).toEqual({
		head: text,
		rest: '',
		hidden: 0,
	});
});

test('a fold keeps the Markdown source of both halves', () => {
	expect(cap_message('1\n2 `x`\n3\n4\n5', 2)).toEqual({
		head: '1\n2 `x`',
		rest: '3\n4\n5',
		hidden: 3,
	});
});

test('a fence cut by the cap stays a fence on both sides', () => {
	const { head, rest, hidden } = cap_message(
		'a\n```js\n1\n2\n3\n```\nz',
		3,
	);

	expect(hidden).toBe(2);

	for (const [source, code] of [
		[head, '1\n2'],
		[rest, '3'],
	]) {
		const fence = nodes(user_markdown(source)).find(
			(n) => n.kind === 'code_fence',
		);

		expect(fence?.attrs.info).toBe('js');
		expect(fence && plain_text(fence)).toBe(code);
	}
});
