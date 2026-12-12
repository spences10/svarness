// Paths the model names for the sandbox file tools: inside the sandbox's
// root, which is all its file scripts reach (files.ts).
import { ToolFailure } from '@svarness/core';
import { file_error, invalid_path_chars } from '@svarness/local';
import { inside } from '@svarness/workspace-host/paths';
import { posix } from 'node:path';
import { outside_error } from './files.ts';

export type SandboxPaths = ReturnType<typeof sandbox_paths>;

export function sandbox_paths(root: string) {
	// The absolute, normalized path the model named, relative to the root
	// or absolute inside it. Symlinks are resolved in the sandbox.
	function locate(path: string) {
		if (!path || path.length > 4096 || invalid_path_chars(path))
			throw new ToolFailure(
				'Expected a path relative to the workspace, or absolute inside it.',
			);
		const absolute = posix.resolve(root, path);

		if (!inside(root, absolute, posix))
			throw new ToolFailure(outside_error);

		return absolute;
	}

	// A file path: not the root, not ending in `.` or `..`.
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
