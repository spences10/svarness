import { ToolFailure } from '@svarness/core';
import {
	file_error,
	has_control,
	inside,
	invalid_path_chars,
} from '@svarness/local';
import { posix } from 'node:path';
import { outside_error } from './files.ts';

export type SandboxPaths = ReturnType<typeof sandbox_paths>;

export function sandbox_paths(root: string) {
	function locate(path: string) {
		if (!path || path.length > 4096 || invalid_path_chars(path))
			throw new ToolFailure(
				'Expected a path relative to the workspace, or absolute inside it.',
			);
		const absolute = posix.resolve(root, path);

		if (!inside(absolute, root)) throw new ToolFailure(outside_error);

		return absolute;
	}

	function file_path(path: string) {
		const last = path.split('/').at(-1);

		if (
			!last ||
			last === '.' ||
			last === '..' ||
			/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(path)
		)
			throw new Error(file_error);
		const file = locate(path);

		if (file === root) throw new Error(file_error);

		return file;
	}

	return { root, locate, file_path };
}

export function utf8_text(content: Uint8Array) {
	try {
		const value = new TextDecoder('utf-8', {
			fatal: true,
			ignoreBOM: true,
		}).decode(content);

		if (has_control(value, true)) throw new Error();

		return value;
	} catch {
		throw new Error('Expected UTF-8 text, not binary data.');
	}
}
