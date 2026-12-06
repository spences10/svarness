import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { isBuiltin } from 'node:module';
import {
	dirname,
	extname,
	isAbsolute,
	relative,
	resolve,
	sep,
} from 'node:path';
import * as v from 'valibot';
import { file_name_issues } from './filenames.ts';
import { prefix_group_issues } from './layout.ts';
import { naming_issues } from './naming.ts';
import {
	external_owners,
	package_policy,
	effect_exempt,
	vendored_paths,
	type PackagePolicy,
} from './policy.ts';
import {
	effect_lines,
	in_runes_scope,
	no_effect_message,
} from './runes.ts';
import {
	oversized,
	size_issues,
	type Oversized,
	type SizeBaseline,
} from './size.ts';
import { collect_imports } from './source.ts';
import {
	nested_ternary_lines,
	nested_ternary_message,
} from './ternaries.ts';

/** Tests, and the preload that compiles rune modules for them. */
const test_support =
	/(\.(test|spec)\.[jt]sx?|(^|\/)svelte-preload\.ts)$/;

/** Node built-ins and Bun's own modules. */
function is_runtime_builtin(specifier: string) {
	return (
		isBuiltin(specifier) ||
		specifier === 'bun' ||
		specifier.startsWith('bun:')
	);
}

const policies = new Map<string, PackagePolicy>(
	Object.entries(package_policy),
);

const dependency_map = v.optional(v.record(v.string(), v.string()));

/** The parts of a package.json the checks read. */
const manifest_schema = v.object({
	name: v.string(),
	exports: v.optional(
		v.union([v.string(), v.record(v.string(), v.unknown())]),
	),
	dependencies: dependency_map,
	devDependencies: dependency_map,
	optionalDependencies: dependency_map,
	peerDependencies: dependency_map,
});

export type Manifest = v.InferOutput<typeof manifest_schema>;

type Package = {
	path: string;
	manifest: Manifest;
};

export type BoundaryIssue = {
	file: string;
	line: number;
	message: string;
};

/** The npm package a bare import specifier refers to. */
function package_of(specifier: string) {
	const parts = specifier.split('/');

	return specifier.startsWith('@')
		? parts.slice(0, 2).join('/')
		: parts[0]!;
}

/** Why `importer` may not use third-party `name`, or undefined. */
function external_violation(importer: string, name: string) {
	for (const rule of external_owners) {
		const matches =
			rule.package instanceof RegExp
				? rule.package.test(name)
				: rule.package === name;

		if (!matches) continue;

		// The first matching rule decides, so specific rules come first.
		return rule.owners.includes(importer)
			? undefined
			: `${name} belongs to ${rule.owners.join(', ')}: ${rule.reason}.`;
	}

	return undefined;
}

const ignored = new Set([
	'node_modules',
	'.git',
	'.svelte-kit',
	'build',
	'dist',
	'coverage',
	'test-results',
	'playwright-report',
]);

/** Every file under a directory, without dependencies and build output. */
function all_files(directory: string): string[] {
	if (!existsSync(directory)) return [];

	return readdirSync(directory, { withFileTypes: true }).flatMap(
		(entry) => {
			if (ignored.has(entry.name)) return [];
			const path = resolve(directory, entry.name);

			return entry.isDirectory() ? all_files(path) : [path];
		},
	);
}

function source_files(directory: string): string[] {
	if (!existsSync(directory)) return [];

	return readdirSync(directory, { withFileTypes: true }).flatMap(
		(entry) => {
			if (ignored.has(entry.name)) return [];
			const path = resolve(directory, entry.name);

			if (entry.isDirectory()) return source_files(path);

			return ['.ts', '.tsx', '.js', '.jsx', '.svelte'].includes(
				extname(path),
			)
				? [path]
				: [];
		},
	);
}

function load_package(path: string): Package {
	return {
		path,
		manifest: v.parse(
			manifest_schema,
			JSON.parse(readFileSync(resolve(path, 'package.json'), 'utf8')),
		),
	};
}

function packages_in(root: string) {
	const packages = [load_package(root)];

	for (const group of ['apps', 'packages']) {
		const path = resolve(root, group);

		if (!existsSync(path)) continue;

		for (const entry of readdirSync(path, { withFileTypes: true })) {
			const directory = resolve(path, entry.name);

			if (
				entry.isDirectory() &&
				existsSync(resolve(directory, 'package.json'))
			) {
				packages.push(load_package(directory));
			}
		}
	}

	return packages;
}

function within(directory: string, file: string) {
	const path = relative(directory, file);

	return (
		path !== '..' && !path.startsWith('..' + sep) && !isAbsolute(path)
	);
}

/** Whether `target` is an app the importing package may not import. */
function private_app(
	root: string,
	target: Package,
	policy?: PackagePolicy,
) {
	return (
		within(resolve(root, 'apps'), target.path) &&
		!policy?.apps?.includes(target.manifest.name)
	);
}

function public_entrypoint(manifest: Manifest, subpath: string) {
	const entries = manifest.exports;

	if (!entries) return false;

	if (v.is(v.string(), entries)) return subpath === '.';
	const keys = Object.keys(entries);

	if (!keys.some((key) => key.startsWith('.')))
		return subpath === '.';

	return keys.some((key) => {
		const wildcard = key.indexOf('*');

		return wildcard < 0
			? key === subpath
			: subpath.startsWith(key.slice(0, wildcard)) &&
					subpath.endsWith(key.slice(wildcard + 1));
	});
}

/** A manifest's dependencies that its policy or an owner rule forbids. */
function dependency_issues(
	manifest: Manifest,
	manifest_file: string,
	packages: ReadonlyMap<string, Package>,
): BoundaryIssue[] {
	const issues: BoundaryIssue[] = [];
	const allowed = policies.get(manifest.name)?.packages;

	const dependencies = {
		...manifest.dependencies,
		...manifest.devDependencies,
		...manifest.optionalDependencies,
		...manifest.peerDependencies,
	};

	for (const name of Object.keys(dependencies)) {
		if (allowed && packages.has(name) && !allowed.includes(name)) {
			issues.push({
				file: manifest_file,
				line: 1,
				message: `${manifest.name} must not depend on ${name}.`,
			});
		}

		const external = packages.has(name)
			? undefined
			: external_violation(manifest.name, name);

		if (external) {
			issues.push({
				file: manifest_file,
				line: 1,
				message: external,
			});
		}
	}

	return issues;
}

export function inspect_boundaries(
	root: string,
	size_baseline: SizeBaseline = {},
) {
	const listed = packages_in(root);

	const packages = new Map(
		listed.map((found) => [found.manifest.name, found]),
	);

	const issues: BoundaryIssue[] = [];
	const too_long: Oversized[] = [];
	const owned: string[] = [];
	let source_count = 0;

	for (const found of listed) {
		const { manifest, path } = found;

		const dependencies = {
			...manifest.dependencies,
			...manifest.devDependencies,
			...manifest.optionalDependencies,
			...manifest.peerDependencies,
		};

		const policy = policies.get(manifest.name);
		const allowed = policy?.packages;

		const manifest_file = relative(
			root,
			resolve(path, 'package.json'),
		);

		if (!policy) {
			issues.push({
				file: manifest_file,
				line: 1,
				message: `${manifest.name} has no boundary policy; add it to tools/checks/policy.ts.`,
			});
		}

		issues.push(
			...dependency_issues(manifest, manifest_file, packages),
		);

		const files =
			path === root
				? [
						...source_files(resolve(root, 'tools')),
						...source_files(resolve(root, 'scripts')),
						...readdirSync(root)
							.filter((name) => name.endsWith('.config.ts'))
							.map((name) => resolve(root, name)),
					]
				: source_files(path);

		for (const file of files) {
			source_count++;

			const report = (line: number, message: string) => {
				issues.push({ file: relative(root, file), line, message });
			};

			let imports;
			const text = readFileSync(file, 'utf8');

			try {
				imports = collect_imports(file, text);
			} catch (error) {
				report(1, `Could not parse imports: ${String(error)}`);
				continue;
			}

			const vendored = vendored_paths.some((prefix) =>
				relative(root, file).startsWith(prefix),
			);

			if (!vendored) {
				for (const issue of naming_issues(file, text)) {
					report(issue.line, issue.message);
				}

				for (const line of nested_ternary_lines(file, text)) {
					report(line, nested_ternary_message);
				}

				too_long.push(...oversized(relative(root, file), text));
				owned.push(relative(root, file));
			}

			if (
				in_runes_scope(relative(root, file)) &&
				!effect_exempt.some(
					(entry) => entry.path === relative(root, file),
				)
			) {
				for (const line of effect_lines(file, text))
					report(line, no_effect_message);
			}

			for (const { specifier, line } of imports) {
				if (specifier.startsWith('.')) {
					if (!within(path, resolve(dirname(file), specifier))) {
						report(
							line,
							'Cross-package source import; use a public package entrypoint.',
						);
					}

					continue;
				}

				if (
					policy?.runtime_agnostic &&
					is_runtime_builtin(specifier) &&
					!test_support.test(file)
				) {
					report(
						line,
						`${manifest.name} is runtime-agnostic; Node built-ins belong outside domain and rules.`,
					);
				}

				if (!specifier.startsWith('@svarness/')) {
					const external = is_runtime_builtin(specifier)
						? undefined
						: external_violation(
								manifest.name,
								package_of(specifier),
							);

					if (external) report(line, external);
					continue;
				}

				const parts = specifier.split('/');
				const name = parts.slice(0, 2).join('/');
				const target = packages.get(name);

				if (!target) {
					report(line, `Unknown package ${name}.`);
					continue;
				}

				if (private_app(root, target, policy)) {
					report(line, 'Application packages are not package APIs.');
				}

				if (name !== manifest.name && !(name in dependencies)) {
					report(
						line,
						`Declare ${name} in ${manifest.name}'s dependencies.`,
					);
				}

				if (
					allowed &&
					name !== manifest.name &&
					!allowed.includes(name)
				) {
					report(line, `${manifest.name} must not import ${name}.`);
				}

				const subpath =
					parts.length === 2 ? '.' : './' + parts.slice(2).join('/');

				if (!public_entrypoint(target.manifest, subpath)) {
					report(
						line,
						`${specifier} is not a public package export.`,
					);
				}
			}
		}
	}

	issues.push(...size_issues(too_long, size_baseline));
	issues.push(...prefix_group_issues(owned));

	issues.push(
		...file_name_issues(
			['apps', 'packages', 'tools'].flatMap((group) =>
				all_files(resolve(root, group)).map((file) =>
					relative(root, file),
				),
			),
		),
	);

	return { issues, source_count, too_long };
}
