import { resolve_path } from '@svarness/local';
import { file_references, linked_path } from '@svarness/presentation';
import { realpath } from 'node:fs/promises';
import { relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { can_open_url } from '../system.ts';

let link_root = '';

export function set_link_root(root: string) {
	link_root = root;
}

export function link_href(
	href: string,
	kind?: 'path',
	directory = link_root,
): string {
	const ref = !kind && file_references(href).next().value;
	const location = ref && ref.label === href ? ref : undefined;
	const path = location?.path ?? linked_path(href, kind);

	if (!path) {
		if (/^file:/i.test(href)) return URL.parse(href)?.href ?? '';

		return can_open_url(href) ? href : '';
	}

	try {
		const url = pathToFileURL(resolve_path(path, directory));
		const line = location?.line ?? (!kind && preview_line(href));

		if (line) url.hash = 'L' + line;

		return url.href;
	} catch {
		return '';
	}
}

export function preview_line(href: string) {
	const match = href.match(/#L([1-9]\d*)$/);

	return match ? Number(match[1]) : undefined;
}

export async function preview_path(href: string) {
	const path = fileURLToPath(href);

	return {
		file: await realpath(path),
		label: relative(link_root, path),
	};
}
