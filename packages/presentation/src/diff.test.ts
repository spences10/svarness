import { expect, test } from 'vite-plus/test';
import { diff, diff_lines, preview } from './diff.ts';

test('an unchanged file previews as no changes', () => {
	expect(preview('a\n', 'a\n')).toBe('(no changes)');
	expect(diff_lines('a\n', 'a\n')).toMatchObject({
		lines: [{ kind: 'unchanged', marker: '' }],
		added: 0,
		removed: 0,
	});
});

test('a changed line shows a hunk header, the removal and the addition', () => {
	expect(preview('a\nb\nc\n', 'a\nB\nc\n')).toBe(
		'@@ -1 +1 @@\n  a\n- b\n+ B\n  c',
	);
});

test('a missing final newline is marked, and carriage returns are visible', () => {
	expect(preview('a', 'a\n')).toContain(
		'\\ No newline at end of file',
	);
	expect(preview('x\r\n', 'y\r\n')).toContain('x␍');
});

test('source text that looks like a diff marker does not change the gutter or totals', () => {
	const { lines, added, removed } = diff_lines(
		'+ context\n+ old\n',
		'+ context\n- new\n@@ header',
	);

	expect([added, removed]).toEqual([2, 1]);
	expect(
		lines.map((l) => [l.kind, l.marker, l.color, l.text]),
	).toEqual([
		['hunk', '', 'accent', '@@ -1 +1 @@'],
		['ctx', '  ', 'text', '+ context'],
		['del', '- ', 'danger', '+ old'],
		['add', '+ ', 'success', '- new'],
		['add', '+ ', 'success', '@@ header'],
		['note', '', 'warning', '\\ No newline at end of file'],
	]);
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
