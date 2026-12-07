import { dirname } from 'node:path';

/** `apps/terminal/src/extensions/talk` and the files under it. */
const extension_path = /^(.*\/extensions)\/([^/]+)(\/|$)/;

/**
 * Why `importer` may not import `target`, or undefined. Both are
 * repo-relative paths; `is_folder` says whether a path is a folder. An extension folder (`extensions/<name>/`) is
 * reached only through its own `extensions/index.ts`, so the app never
 * names an extension and extensions do not reach into each other.
 */
export function extension_import_issue(
	importer: string,
	target: string,
	is_folder: (path: string) => boolean,
) {
	const found = extension_path.exec(target);

	if (!found) return undefined;
	const [, extensions, name] = found;
	const folder = `${extensions}/${name}`;

	// `extensions/extension` is a shared file beside the list, not an extension.
	if (!is_folder(folder)) return undefined;

	if (importer.startsWith(folder + '/')) return undefined;

	if (dirname(importer) === extensions) return undefined;

	return `Import ${name} through ${extensions}/index.ts; an extension's files are its own.`;
}
