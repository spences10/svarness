import { expect, test } from 'vite-plus/test';
import { cap_message, split_message } from './user-message.ts';

const text_of = (blocks: ReturnType<typeof split_message>) =>
	blocks
		.map((b) =>
			b.kind === 'fence'
				? b.code
				: b.pieces.map((p) => p.text).join(''),
		)
		.join('\n');

// Text the reply parser would turn into a directive, a link, a widget or
// nothing at all. Every one is shown as typed, as one plain text.
const verbatim = [
	'\t::widget(id=1)',
	'    ::command(id=1)',
	'a\n\n\t::widget(id=1)',
	'\t:::callout(kind=warning)\n\tDANGER\n\t:::',
	'~~~\n::widget(id=1)\n~~~',
	'::change(index=0)\n\n:::details(summary=a)\nbody\n:::',
	'std::vec[0]',
	'x:y[1]',
	'a :b[c] d',
	' import x from "y"',
	'import {\n  a,\n  b,\n} from "y"',
	'[1]: http://a.com',
	'[^note]: text',
	'# comment',
	'__init__ and "_x_" and *files*',
	'C:\\*\\_x and \\\\server\\share',
	'Traceback:\n    File "a.py", line 1\n        raise X',
	'a:\n  b:\n    - c',
	'[x](javascript:alert(1)) ![i](http://a/b.png)',
	'one\n\n\n\ntwo',
	'{#if a}\nhi\n{/if} {@html x} <b>x</b> <!-- c --> <Foo bar={1} />',
	'---\na: b\n---\nhello',
	'> ```\n> ::widget(id=1)\n> ```',
	'  \t trailing spaces   ',
	'a `unclosed span and ``` three',
	'    ```\n    ::widget(id=1)\n    ```',
];

test.each(verbatim)('%j is one plain text, as typed', (input) => {
	const blocks = split_message(input);

	expect(blocks.map((b) => b.kind)).toEqual(['text']);
	expect(text_of(blocks)).toBe(input);
});

test('an import line with a code span, and a fence opened inside a list, lose nothing but backticks', () => {
	expect(text_of(split_message('import `x` from "y"'))).toBe(
		'import x from "y"',
	);
	expect(
		split_message('- ```\n  ::widget(id=1)\n  ```').map(
			(b) => b.kind,
		),
	).toEqual(['text', 'fence']);
	expect(text_of(split_message('- ```\n  ::widget(id=1)\n'))).toBe(
		'- ```\n  ::widget(id=1)\n',
	);
});

test('a closed fence with a language is a code block; the text around it stays', () => {
	expect(
		split_message('before\n```ts\nlet a = 1;\n```\nafter'),
	).toEqual([
		{ kind: 'text', pieces: [{ text: 'before', code: false }] },
		{ kind: 'fence', code: 'let a = 1;', info: 'ts' },
		{ kind: 'text', pieces: [{ text: 'after', code: false }] },
	]);
});

test('an unclosed fence runs to the end and is still code', () => {
	expect(split_message('```\n::widget(id=1)\n{a}')).toEqual([
		{ kind: 'fence', code: '::widget(id=1)\n{a}', info: '' },
	]);
});

test('a longer fence holds shorter ones, and a tilde fence is text', () => {
	expect(split_message('````md\n```\nx\n```\n````')).toEqual([
		{ kind: 'fence', code: '```\nx\n```', info: 'md' },
	]);
	expect(split_message(' ```\nx\n  ```')).toEqual([
		{ kind: 'fence', code: 'x', info: '' },
	]);
});

test('inline spans are code, matched by run length on one line', () => {
	expect(split_message('use `a b` and ``x ` y`` now')).toEqual([
		{
			kind: 'text',
			pieces: [
				{ text: 'use ', code: false },
				{ text: 'a b', code: true },
				{ text: ' and ', code: false },
				{ text: 'x ` y', code: true },
				{ text: ' now', code: false },
			],
		},
	]);
	expect(text_of(split_message('a `b\nc` d'))).toBe('a `b\nc` d');
});

test('CRLF input is shown with plain line breaks', () => {
	expect(text_of(split_message('a\r\nb\r\n```\r\nx\r\n```'))).toBe(
		'a\nb\nx',
	);
});

test('a lone carriage return is shown as a mark, never passed on or turned into a line break', () => {
	const blocks = split_message('a\rb\r\nc\r\r');

	expect(text_of(blocks)).toBe('a␍b\nc␍␍');
	expect(JSON.stringify(blocks)).not.toContain('\\r');
});

test('a 10,000 line paste splits and caps quickly', () => {
	const lines = Array.from(
		{ length: 10_000 },
		(_, i) => `line ${i} with \`code\` and {braces}`,
	);

	lines.splice(5000, 0, '```ts', 'let a = 1;', '```');

	const start = performance.now();
	const blocks = split_message(lines.join('\n'));
	const { hidden } = cap_message(blocks, 12);

	expect(performance.now() - start).toBeLessThan(500);
	expect(hidden).toBe(10_001 - 12);
});

test('a message within the cap is not cut', () => {
	const blocks = split_message('a\nb\nc');

	expect(cap_message(blocks, 3)).toEqual({
		head: blocks,
		rest: [],
		hidden: 0,
	});
});

test('a long text is cut after the cap and the hidden lines are counted', () => {
	const blocks = split_message('1\n2 `x`\n3\n4\n5');
	const { head, rest, hidden } = cap_message(blocks, 2);

	expect(hidden).toBe(3);
	expect(text_of(head)).toBe('1\n2 x');
	expect(text_of(rest)).toBe('3\n4\n5');
});

test('a fence cut by the cap stays a fence on both sides', () => {
	const { head, rest, hidden } = cap_message(
		split_message('a\n```js\n1\n2\n3\n```\nz'),
		3,
	);

	expect(hidden).toBe(2);
	expect(head).toEqual([
		{ kind: 'text', pieces: [{ text: 'a', code: false }] },
		{ kind: 'fence', code: '1\n2', info: 'js' },
	]);
	expect(rest).toEqual([
		{ kind: 'fence', code: '3', info: 'js' },
		{ kind: 'text', pieces: [{ text: 'z', code: false }] },
	]);
});
