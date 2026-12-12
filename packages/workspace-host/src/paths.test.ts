import { posix, win32 } from 'node:path';
import { expect, test } from 'vite-plus/test';
import { inside, relative_inside } from './paths.ts';

test('only a full parent segment escapes the root', () => {
	for (const paths of [posix, win32]) {
		const root = paths === posix ? '/work/app' : 'C:\\work\\app';

		const from_root = (name: string) =>
			relative_inside(root, paths.join(root, name), paths);

		expect(inside(root, root, paths)).toBe(true);
		expect(from_root('sub/..')).toBe('');
		expect(from_root('..notes/a')).toBe(paths.join('..notes', 'a'));
		expect(from_root('..')).toBeUndefined();
		expect(from_root('sub/../../app2')).toBeUndefined();
	}

	expect(inside('C:\\work', 'D:\\work', win32)).toBe(false);
	expect(inside('/work', '/work/..\\a', posix)).toBe(true);
});
