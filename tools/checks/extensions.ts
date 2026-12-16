import { dirname } from 'node:path';

const extension_path = /^(.*\/extensions)\/([^/]+)(\/|$)/;

export function extension_import_issue(
	importer: string,
	target: string,
	is_folder: (path: string) => boolean,
) {
	const found = extension_path.exec(target);

	if (!found) return undefined;
	const [, extensions, name] = found;
	const folder = `${extensions}/${name}`;

	if (!is_folder(folder)) return undefined;

	if (importer.startsWith(folder + '/')) return undefined;

	if (dirname(importer) === extensions) return undefined;

	return `Import ${name} through ${extensions}/index.ts; an extension's files are its own.`;
}
