import { posix, win32 } from 'node:path';
import { expect, test } from 'vite-plus/test';
import { expand_home, starts_with_parent_segment } from './paths.ts';

test.each([
	['~', '/home/me'],
	['~/docs/../note', '/home/me/docs/../note'],
	['~other/note', '~other/note'],
	['docs/~/note', 'docs/~/note'],
])('expands only a leading home segment in %s', (path, expected) => {
	expect(expand_home(path, '/home/me')).toBe(expected);
});

test.each([
	['/work/app', false],
	['/work/app/src', false],
	['/work/app/..notes', false],
	['/work/other', true],
	['/work', true],
] as const)('from /work/app to %s', (path, parent) => {
	for (const { relative, sep } of [posix, win32]) {
		const rel = relative('/work/app', path);

		expect(starts_with_parent_segment(rel, sep)).toBe(parent);
	}
});

test('the caller chooses the separator and checks absolute paths', () => {
	const sibling = win32.relative('C:/app', 'C:/other');
	const drive = win32.relative('C:/app', 'D:/other');

	expect(starts_with_parent_segment(sibling, '/')).toBe(false);
	expect(starts_with_parent_segment(drive, win32.sep)).toBe(false);
	expect(win32.isAbsolute(drive)).toBe(true);
});
