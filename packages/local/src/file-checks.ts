import { write_bytes } from '@svarness/domain';
import { relative } from 'node:path';

export const read_bytes = 1_048_576;
export const list_entries = 100;
export const list_inspected = 1_000;

export function has_control(
	text: string,
	allow_text_whitespace = false,
) {
	for (let i = 0; i < text.length; i++) {
		const code = text.charCodeAt(i);

		if (code >= 32 && code !== 127) continue;

		if (
			allow_text_whitespace &&
			(code === 9 || code === 10 || code === 12 || code === 13)
		)
			continue;

		return true;
	}

	return false;
}

export function writable_bytes(text: string) {
	if (!text.isWellFormed() || has_control(text, true))
		throw new Error('Expected UTF-8 text, not binary data.');

	const bytes = Buffer.from(text, 'utf8');

	if (bytes.length > write_bytes)
		throw new Error(`Size limit is ${write_bytes} bytes.`);

	return bytes;
}

export function invalid_path_chars(path: string) {
	return (
		path.includes(':') || path.includes('\\') || has_control(path)
	);
}

export const missing_error =
	'Path missing, inaccessible, or not a real file/directory.';

export const file_error = 'Expected a file path.';

export function inside(path: string, root: string) {
	const rel = relative(root, path);

	return (
		rel === '' ||
		(rel !== '..' && !rel.startsWith('../') && !rel.startsWith('/'))
	);
}
