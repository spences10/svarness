import { expect, test } from 'vite-plus/test';
import { diff, diff_lines, line_color, preview } from './diff.ts';
import { themes } from './theme/palettes.ts';

test('an unchanged file previews as no changes', () => {
	expect(preview('a\n', 'a\n')).toBe('(no changes)');
	expect(diff_lines('a\n', 'a\n')).toEqual(['(no changes)']);
});

test('a changed line shows a hunk header, the removal and the addition', () => {
	expect(diff_lines('a\nb\nc\n', 'a\nB\nc\n')).toEqual([
		'@@ -1 +1 @@',
		'  a',
		'- b',
		'+ B',
		'  c',
	]);
});

test('a missing final newline is marked, and carriage returns are visible', () => {
	expect(diff_lines('a', 'a\n')).toContain(
		'\\ No newline at end of file',
	);
	expect(diff_lines('x\r\n', 'y\r\n').join('\n')).toContain('x␍');
});

test('diff lines are coloured by their marker', () => {
	const theme = themes[0];
	expect(line_color('+ a', theme)).toBe(theme.success);
	expect(line_color('- a', theme)).toBe(theme.danger);
	expect(line_color('@@ -1 +1 @@', theme)).toBe(theme.accent);
	expect(line_color('  a', theme)).toBe(theme.text);
});

test('diff aligns moved and inserted lines, removals before additions', () => {
	expect(
		diff(['a', 'b', 'c', 'd'], ['a', 'x', 'c', 'd', 'e']),
	).toEqual([
		[0, 'a'],
		[1, 'b'],
		[-1, 'x'],
		[0, 'c'],
		[0, 'd'],
		[-1, 'e'],
	]);
	expect(diff([], ['a'])).toEqual([[-1, 'a']]);
	expect(diff(['a'], [])).toEqual([[1, 'a']]);
});

test('a huge rewrite falls back to one replacement', () => {
	const a = Array.from({ length: 3000 }, (_, i) => `a${i}`);
	const b = Array.from({ length: 3000 }, (_, i) => `b${i}`);
	const changes = diff(a, b);
	expect(changes).toHaveLength(6000);
	expect(changes[0]).toEqual([1, 'a0']);
	expect(changes[3000]).toEqual([-1, 'b0']);
});
