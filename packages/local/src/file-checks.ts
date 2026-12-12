// Limits, checks and messages the model's file tools share, here and in
// a sandbox (packages/sandbox/src/tools.ts).
import { has_control } from '@svarness/core';
import { relative } from 'node:path';

export const read_bytes = 1_048_576;
export const list_entries = 100;
export const list_inspected = 1_000;

export function invalid_path_chars(path: string) {
	return (
		path.includes(':') || path.includes('\\') || has_control(path)
	);
}

export const missing_error =
	'Path missing, inaccessible, or not a real file/directory.';

export const file_error = 'Expected a file path.';

// True when `path` is `root` or under it. Both are absolute.
export function inside(path: string, root: string) {
	const rel = relative(root, path);

	return (
		rel === '' ||
		(rel !== '..' && !rel.startsWith('../') && !rel.startsWith('/'))
	);
}
