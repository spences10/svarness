import { dirname } from 'node:path';

/** `apps/terminal/src/features/talk` and the files under it. */
const feature_path = /^(.*\/features)\/([^/]+)(\/|$)/;

/**
 * Why `importer` may not import `target`, or undefined. Both are
 * repo-relative paths; `is_folder` says whether a path is a folder. A feature folder (`features/<name>/`) is
 * reached only through its own `features/index.ts`, so the app never
 * names a feature and features do not reach into each other.
 */
export function feature_import_issue(
	importer: string,
	target: string,
	is_folder: (path: string) => boolean,
) {
	const found = feature_path.exec(target);

	if (!found) return undefined;
	const [, features, name] = found;
	const folder = `${features}/${name}`;

	// `features/feature` is a shared file beside the list, not a feature.
	if (!is_folder(folder)) return undefined;

	if (importer.startsWith(folder + '/')) return undefined;

	if (dirname(importer) === features) return undefined;

	return `Import ${name} through ${features}/index.ts; a feature's files are its own.`;
}
