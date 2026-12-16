import {
	mkdir,
	mkdtemp,
	realpath,
	rm,
	symlink,
	writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect, test } from 'vite-plus/test';
import {
	link_href,
	preview_path,
	set_link_root,
} from './link-href.ts';

test('relative and workspace links become absolute file URLs, other schemes stay', () => {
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
	expect(link_href('../outside')).toBe('');
});

test('a preview requires both the link and its target inside the workspace', async () => {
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

		for (const href of [
			link_href('link'),
			pathToFileURL(outside).href,
			pathToFileURL(incoming).href,
		])
			await expect(preview_path(href)).rejects.toThrow(
				'Only workspace files',
			);
	} finally {
		set_link_root('');
		await rm(scratch, { recursive: true, force: true });
	}
});
