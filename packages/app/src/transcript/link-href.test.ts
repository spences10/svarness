import {
	mkdir,
	mkdtemp,
	realpath,
	rm,
	symlink,
	writeFile,
} from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect, test, vi } from 'vite-plus/test';
import {
	link_href,
	preview_path,
	set_link_root,
} from './link-href.ts';

test('paths become absolute file URLs, handler links keep their target', () => {
	set_link_root('/work/project');
	expect(link_href('README.md')).toBe(
		'file:///work/project/README.md',
	);
	expect(link_href('docs/a%20b.md#c')).toBe(
		'file:///work/project/docs/a%20b.md',
	);
	expect(link_href('/work/project/x.ts')).toBe(
		'file:///work/project/x.ts',
	);
	expect(link_href('https://x.y/z')).toBe('https://x.y/z');
	expect(link_href('#top')).toBe('');
	expect(link_href('docs/a%20b#c.md', 'path')).toBe(
		'file:///work/project/docs/a%2520b%23c.md',
	);
	expect(link_href('../outside')).toBe('file:///work/outside');
	expect(link_href('~/notes.txt')).toBe(
		pathToFileURL(join(homedir(), 'notes.txt')).href,
	);
	expect(link_href('FILE:///tmp/notes')).toBe('file:///tmp/notes');
	expect(link_href('a%00b')).toBe('');
});

test('previews follow symlinks across the workspace boundary', async () => {
	const scratch = await mkdtemp(
		join(await realpath(tmpdir()), 'preview-'),
	);

	const root = join(scratch, 'workspace');
	const inside = join(root, 'notes.txt');
	const outside = join(scratch, 'outside.txt');
	const incoming = join(scratch, 'incoming');
	set_link_root(root);

	try {
		await mkdir(root);
		await writeFile(inside, 'notes');
		await writeFile(outside, 'outside');
		await symlink(outside, join(root, 'link'));
		await symlink(inside, incoming);
		expect(await preview_path(link_href('notes.txt'))).toEqual({
			file: inside,
			label: 'notes.txt',
		});

		expect(await preview_path(link_href('link'))).toEqual({
			file: outside,
			label: 'link',
		});
		vi.stubEnv('HOME', scratch);
		vi.stubEnv('USERPROFILE', scratch);

		for (const href of [
			link_href(outside),
			link_href('../outside.txt'),
			link_href('~/outside.txt'),
			link_href('~/outside.txt', 'path'),
			link_href(pathToFileURL(outside).href),
		]) {
			expect(await preview_path(href)).toEqual({
				file: outside,
				label: '../outside.txt',
			});
		}

		expect(await preview_path(pathToFileURL(incoming).href)).toEqual({
			file: inside,
			label: '../incoming',
		});
	} finally {
		vi.unstubAllEnvs();
		set_link_root('');
		await rm(scratch, { recursive: true, force: true });
	}
});
