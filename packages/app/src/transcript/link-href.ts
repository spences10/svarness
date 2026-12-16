import { inside } from '@svarness/local';
import { has_scheme, linked_path } from '@svarness/presentation';
import { realpath } from 'node:fs/promises';
import { relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

let link_root = '';

export function set_link_root(root: string) {
	link_root = root;
}

export function link_href(href: string, kind?: 'path'): string {
	const path = linked_path(href, kind);

	if (!path) return has_scheme(href) ? href : '';

	if (!link_root || path.startsWith('~/')) return '';
	const file = resolve(link_root, path);

	return inside(file, link_root) ? pathToFileURL(file).href : '';
}

export async function preview_path(href: string) {
	const path = fileURLToPath(href);
	const outside = 'Only workspace files can be previewed.';

	if (!link_root || !inside(path, link_root))
		throw new Error(outside);
	const file = await realpath(path);

	if (!inside(file, link_root)) throw new Error(outside);

	return { file, label: relative(link_root, path) };
}
