import { resolve_path } from '@svarness/local';
import { linked_path } from '@svarness/presentation';
import { realpath } from 'node:fs/promises';
import { relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { can_open_url } from '../system.ts';

let link_root = '';

export function set_link_root(root: string) {
	link_root = root;
}

export function link_href(href: string, kind?: 'path'): string {
	const path = linked_path(href, kind);

	if (!path) {
		if (/^file:/i.test(href)) return URL.parse(href)?.href ?? '';

		return can_open_url(href) ? href : '';
	}

	try {
		return pathToFileURL(resolve_path(path, link_root)).href;
	} catch {
		return '';
	}
}

export async function preview_path(href: string) {
	const path = fileURLToPath(href);

	return {
		file: await realpath(path),
		label: relative(link_root, path),
	};
}
