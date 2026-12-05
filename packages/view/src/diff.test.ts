import { expect, test } from 'bun:test';
import { diff_lines, line_color, preview } from './diff';
import { themes } from './theme';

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
