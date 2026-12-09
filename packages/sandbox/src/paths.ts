// Paths the model names for the sandbox file tools: inside the sandbox's
// root, not on the secrets denylist, as the local file tools check them
// (packages/local/src/workspace-tools.ts).
import { ToolFailure } from '@svarness/core';
import {
	Denied,
	file_error,
	has_control,
	inside,
	invalid_path_chars,
	type Guardrails,
} from '@svarness/local';
import { posix } from 'node:path';
import { outside_error } from './files.ts';

export type SandboxPaths = ReturnType<typeof sandbox_paths>;

export function sandbox_paths(
	root: string,
	policy: () => Guardrails,
) {
	const allowed = (path: string) => {
		if (policy().denied(path, root)) throw new Denied();

		return path;
	};

	// The absolute, normalized path the model named, relative to the root
	// or absolute inside it. Symlinks are resolved in the sandbox.
	function locate(path: string) {
		if (!path || path.length > 4096 || invalid_path_chars(path))
			throw new ToolFailure(
				'Expected a path relative to the workspace, or absolute inside it.',
			);
		const absolute = posix.resolve(root, path);

		if (!inside(absolute, root)) throw new ToolFailure(outside_error);

		return allowed(absolute);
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

	return { root, allowed, locate, file_path };
}

/** The text of a file, or why the file tools refuse it. */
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
