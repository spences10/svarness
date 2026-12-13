import { mkdtemp, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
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

test('a workspace preview rejects links that resolve outside the workspace', async () => {
	const root = await mkdtemp(join(tmpdir(), 'preview-'));
	set_link_root(root);

	try {
		await symlink('..', join(root, 'outside'));
		await expect(preview_path(link_href('outside'))).rejects.toThrow(
			'Only workspace files',
		);
		await expect(preview_path('file:///etc/passwd')).rejects.toThrow(
			'Only workspace files',
		);
	} finally {
		set_link_root('');
		await rm(root, { recursive: true, force: true });
	}
});
