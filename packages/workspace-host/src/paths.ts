import host from 'node:path';

/** Host-relative paths for Git and POSIX sandboxes. */
export const to_posix = (path: string) =>
	path.split(host.sep).join('/');

/** Lexical only: '' for the root, undefined outside it. */
export function relative_inside(
	root: string,
	path: string,
	paths = host,
) {
	const rel = paths.relative(root, path);

	if (
		rel === '..' ||
		rel.startsWith(`..${paths.sep}`) ||
		paths.isAbsolute(rel)
	)
		return undefined;

	return rel;
}

/** The root itself or any descendant. */
export const inside = (root: string, path: string, paths = host) =>
	relative_inside(root, path, paths) !== undefined;
