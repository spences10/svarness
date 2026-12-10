// Limits, checks and messages the model's file tools share, here and in
// a sandbox (packages/sandbox/src/tools.ts).
import { relative } from 'node:path';

export const read_bytes = 1_048_576;

// Files the assistant may edit can be larger than what it may read in one call.
export const write_bytes = 262_144;
export const list_entries = 100;
export const list_inspected = 1_000;

export function has_control(
	text: string,
	allow_text_whitespace = false,
) {
	for (let i = 0; i < text.length; i++) {
		const code = text.charCodeAt(i);

		if (code >= 32 && code !== 127) continue;

		// Text files can contain tabs, LF, form feed, and CR; paths cannot.
		if (
			allow_text_whitespace &&
			(code === 9 || code === 10 || code === 12 || code === 13)
		)
			continue;

		return true;
	}

	return false;
}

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
