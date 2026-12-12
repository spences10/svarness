import { missing_error } from '@svarness/local';
import { transcript_links } from '@svarness/view';
import { inside } from '@svarness/workspace-host/paths';
import { realpath } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

// Where relative links in replies resolve from; set once at start.
let link_root = '';

export function set_link_root(root: string) {
	link_root = root;
}

function workspace_path(root: string, path: string) {
	const file = resolve(root, path);

	return root && inside(root, file) ? file : '';
}

export const link_href = transcript_links(
	(href) => href,
	(path) => {
		const file = workspace_path(link_root, path);

		return file ? pathToFileURL(file).href : '';
	},
);

// /file's query is already decoded. Check both the name and symlink target
// before handing the absolute path to the unrestricted workspace read tool.
export async function twin_file(root: string, path: string) {
	const file = workspace_path(root, path);
	const target = file && (await realpath(file).catch(() => ''));

	if (!target || !inside(root, target))
		throw new Error(missing_error);

	return target;
}
