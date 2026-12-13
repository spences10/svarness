import { realpathSync } from 'node:fs';
import {
	dirname,
	isAbsolute,
	relative,
	resolve,
	sep,
} from 'node:path';

// Keep the spelling used to open a file separate from its comparison key.
export function canonical_path(path: string) {
	try {
		return realpathSync(path);
	} catch {
		return resolve(path);
	}
}

export function path_key(path: string) {
	const absolute = resolve(path);

	return process.platform === 'win32'
		? absolute.toLowerCase()
		: absolute;
}

export function within_folder(parent: string, path: string) {
	const rel = relative(parent, path);

	return (
		!isAbsolute(rel) && rel !== '..' && !rel.startsWith(`..${sep}`)
	);
}

// Nearest first. When the workspace is outside home, walk to the root.
export function* folder_chain(start: string, home?: string) {
	let dir = resolve(start);

	while (true) {
		yield dir;
		const parent = dirname(dir);

		if (dir === parent || (home && path_key(dir) === path_key(home)))
			return;
		dir = parent;
	}
}
