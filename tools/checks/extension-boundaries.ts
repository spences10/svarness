import { readFileSync } from 'node:fs';
import {
	basename,
	dirname,
	isAbsolute,
	matchesGlob,
	relative,
	resolve,
} from 'node:path';
import { fileURLToPath } from 'node:url';
import * as v from 'valibot';
import { parse } from 'yaml';
import type { BoundaryIssue } from './boundaries.ts';
import { package_of } from './externals.ts';
import {
	boundary_files,
	extension_directories,
	extension_package,
} from './files.ts';
import {
	config_references,
	manifest_references,
} from './manifests.ts';
import { collect_imports, type SourceImport } from './source.ts';

function violation(
	root: string,
	file: string,
	raw: string,
	names: ReadonlyMap<string, string>,
) {
	const owner = extension_package(file);

	const ref = raw
		.replaceAll('\\', '/')
		.replace(/^(?:file:|link:|portal:)(?!\/\/)/, '');

	if (
		ref.startsWith('.') ||
		isAbsolute(ref) ||
		ref.startsWith('file://')
	) {
		const target = resolve(
			root,
			dirname(file),
			ref.startsWith('file://') ? fileURLToPath(ref) : ref,
		);

		const path = relative(root, target);

		if (owner && path !== owner && extension_package(path) !== owner)
			return 'Extension paths must stay inside their package';

		if (
			!owner &&
			(path === 'extensions' || path.startsWith('extensions/'))
		)
			return 'The host must not import or bundle extension source';

		return;
	}

	const name = package_of(
		ref.replace(/^npm:/, '').replace(/(?!^)@[^/]*$/, ''),
	);

	if (owner) {
		if (ref.startsWith('workspace:'))
			return 'Extensions cannot use workspace dependencies';

		if (name.startsWith('@svarness/') || ref.startsWith('svarness/'))
			return 'Extensions must use the public svarness API';
	}

	if (names.has(name) && names.get(name) !== owner)
		return 'Extension packages are independent; do not import, depend on or bundle them';
}

function references(file: string, text: string): SourceImport[] {
	if (!file.endsWith('.json')) return collect_imports(file, text);

	const paths =
		basename(file) === 'package.json'
			? manifest_references(text)
			: config_references(file, text);

	return paths.map((specifier) => ({ specifier, line: 1 }));
}

function workspace_issues(
	file: string,
	text: string,
	dirs: string[],
): BoundaryIssue[] {
	const { packages } = v.parse(
		v.object({ packages: v.array(v.string()) }),
		parse(text),
	);

	return dirs.flatMap((dir) => {
		const included = packages.some((glob) =>
			matchesGlob(dir, glob.replace(/^\.\//, '')),
		);

		const excluded = packages.some(
			(glob) =>
				glob.startsWith('!') && matchesGlob(dir, glob.slice(1)),
		);

		return included && !excluded
			? [
					{
						file,
						line: 1,
						message: dir + ' must not be a host workspace package.',
					},
				]
			: [];
	});
}

export function extension_policy(root: string) {
	const names = new Map<string, string>();
	const issues: BoundaryIssue[] = [];
	const dirs = extension_directories(root);

	for (const dir of dirs) {
		const file = `${dir}/package.json`;

		try {
			const text = readFileSync(resolve(root, file), 'utf8');

			const { name } = v.parse(
				v.object({ name: v.pipe(v.string(), v.nonEmpty()) }),
				JSON.parse(text),
			);

			names.set(name, dir);
		} catch {
			issues.push({
				file,
				line: 1,
				message:
					'An independent extension needs a package.json with a name.',
			});
		}
	}

	function check(
		file: string,
		text: string,
		imports?: SourceImport[],
	): BoundaryIssue[] {
		try {
			if (file === 'pnpm-workspace.yaml')
				return workspace_issues(file, text, dirs);

			return (imports ?? references(file, text)).flatMap(
				({ specifier, line }) => {
					const problem = violation(root, file, specifier, names);

					return problem
						? [{ file, line, message: `${problem}: ${specifier}.` }]
						: [];
				},
			);
		} catch (error) {
			return [
				{
					file,
					line: 1,
					message: `Cannot check extension boundaries: ${String(error)}`,
				},
			];
		}
	}

	return { issues, check };
}

export function extension_issues(
	root: string,
	collected: ReadonlyMap<string, SourceImport[]>,
) {
	const { issues, check } = extension_policy(root);

	for (const file of boundary_files(root)) {
		const imports = collected.get(file);

		const text = imports
			? ''
			: readFileSync(resolve(root, file), 'utf8');

		issues.push(...check(file, text, imports));
	}

	return issues;
}
