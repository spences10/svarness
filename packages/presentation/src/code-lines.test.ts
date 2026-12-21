import { expect, test } from 'vite-plus/test';
import {
	clip_segments,
	code_lines,
	diff_rows,
	path_language,
} from './code-lines.ts';
import { diff_lines } from './diff.ts';

test('the language comes from the file extension', () => {
	expect(path_language('src/a.ts')).toBe('typescript');
	expect(path_language('a/b.svelte')).toBe('svelte');
	expect(path_language('Makefile')).toBeUndefined();
	expect(path_language('.gitignore')).toBeUndefined();
});

test('code lines keep their leading whitespace and token colours', () => {
	const lines = code_lines(
		'if (a) {\n    return 1;\n}',
		'typescript',
	);

	expect(lines).toHaveLength(3);
	expect(lines[1].map((s) => s.text).join('')).toBe('    return 1;');
	expect(lines[1].some((s) => s.token === 'keyword')).toBe(true);
});

test('clipping keeps indentation and ends in an ellipsis', () => {
	const clipped = clip_segments(
		[{ text: '    const x = "long text"', token: undefined }],
		12,
	);

	expect(clipped.map((s) => s.text).join('')).toBe(
		'    const x =…'.slice(0, 11) + '…',
	);
	expect(clip_segments([{ text: 'short' }], 12)).toEqual([
		{ text: 'short' },
	]);
});

test('the visible diff keeps code highlighting aligned across newline notes', () => {
	const { lines, added } = diff_lines(
		'let a = 1;',
		'const a = 2;\nconst b = 3;\n',
	);

	const rows = diff_rows(lines.slice(0, 4), 'typescript');

	expect(added).toBe(2);
	expect(
		rows.map((r) => [
			r.marker,
			r.segments.map((s) => s.text).join(''),
		]),
	).toEqual([
		['', '@@ -1 +1 @@'],
		['- ', 'let a = 1;'],
		['', '\\ No newline at end of file'],
		['+ ', 'const a = 2;'],
	]);
	expect(rows[3].segments.some((s) => s.token === 'keyword')).toBe(
		true,
	);
});
