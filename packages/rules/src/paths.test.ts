import { posix, win32 } from 'node:path';
import { expect, test } from 'vite-plus/test';
import { expand_home, outside_root } from './paths.ts';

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
	for (const paths of [posix, win32]) {
		const rel = paths.relative('/work/app', path);

		expect(outside_root(rel, paths.isAbsolute, paths.sep)).toBe(
			parent,
		);
	}
});

test('absolute paths are outside even without a parent segment', () => {
	const drive = win32.relative('C:/app', 'D:/other');

	expect(outside_root(drive, win32.isAbsolute, win32.sep)).toBe(true);
	expect(outside_root(drive, win32.isAbsolute)).toBe(true);
	expect(outside_root('..\\other', posix.isAbsolute, '/')).toBe(
		false,
	);
});
