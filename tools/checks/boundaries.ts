import {
	existsSync,
	readFileSync,
	readdirSync,
	statSync,
} from 'node:fs';
import { isBuiltin } from 'node:module';
import {
	dirname,
	isAbsolute,
	relative,
	resolve,
	sep,
} from 'node:path';
import * as v from 'valibot';
import {
	button_lines,
	in_composer_scope,
	no_button_message,
} from './buttons.ts';
import { extension_import_issue } from './extensions.ts';
import { file_name_issues } from './filenames.ts';
import { all_files, source_files } from './files.ts';
import { prefix_group_issues } from './layout.ts';
import { naming_issues } from './naming.ts';
import {
	external_owners,
	package_policy,
	composer_button_exempt,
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

/** What the checks on one package's files share. */
type PackageContext = {
	root: string;
	found: Package;
	packages: ReadonlyMap<string, Package>;
	policy: PackagePolicy | undefined;
	dependencies: Record<string, string>;
};

type Report = (line: number, message: string) => void;

/** The issues for one `@svarness/...` import. */
function workspace_import_issues(
	context: PackageContext,
	specifier: string,
): string[] {
	const { root, found, packages, policy, dependencies } = context;
	const { manifest } = found;
	const allowed = policy?.packages;
	const issues: string[] = [];
	const parts = specifier.split('/');
	const name = parts.slice(0, 2).join('/');
	const target = packages.get(name);

	if (!target) return [`Unknown package ${name}.`];

	if (private_app(root, target, policy))
		issues.push('Application packages are not package APIs.');

	if (name !== manifest.name && !(name in dependencies))
		issues.push(
			`Declare ${name} in ${manifest.name}'s dependencies.`,
		);

	if (allowed && name !== manifest.name && !allowed.includes(name))
		issues.push(`${manifest.name} must not import ${name}.`);

	const subpath =
		parts.length === 2 ? '.' : './' + parts.slice(2).join('/');

	if (!public_entrypoint(target.manifest, subpath))
		issues.push(`${specifier} is not a public package export.`);

	return issues;
}

/** Check each import of one file against the package's policy. */
function check_imports(
	context: PackageContext,
	file: string,
	imports: { specifier: string; line: number }[],
	report: Report,
) {
	const { policy, found } = context;

	for (const { specifier, line } of imports) {
		if (specifier.startsWith('.')) {
			const target = resolve(dirname(file), specifier);

			if (!within(found.path, target))
				report(
					line,
					'Cross-package source import; use a public package entrypoint.',
				);

			const extension = extension_import_issue(
				relative(context.root, file),
				relative(context.root, target),
				(path) =>
					statSync(resolve(context.root, path), {
						throwIfNoEntry: false,
					})?.isDirectory() ?? false,
			);

			if (extension) report(line, extension);
			continue;
		}

		if (
			policy?.runtime_agnostic &&
			is_runtime_builtin(specifier) &&
			!test_support.test(file)
		) {
			report(
				line,
				`${found.manifest.name} is runtime-agnostic; Node built-ins belong outside domain and rules.`,
			);
		}

		if (!specifier.startsWith('@svarness/')) {
			const external = is_runtime_builtin(specifier)
				? undefined
				: external_violation(
						found.manifest.name,
						package_of(specifier),
					);

			if (external) report(line, external);
			continue;
		}

		for (const message of workspace_import_issues(context, specifier))
			report(line, message);
	}
}

/** The source files a package owns, or the repo's own tooling for the root. */
function package_files(root: string, path: string) {
	if (path !== root) return source_files(path);

	return [
		...source_files(resolve(root, 'tools')),
		...source_files(resolve(root, 'scripts')),
		...readdirSync(root)
			.filter((name) => name.endsWith('.config.ts'))
			.map((name) => resolve(root, name)),
	];
}

type Inspected = {
	issues: BoundaryIssue[];
	too_long: Oversized[];
	owned: string[];
};

/** Every check that reads one source file. */
function inspect_file(
	context: PackageContext,
	file: string,
	into: Inspected,
) {
	const name = relative(context.root, file);

	const report: Report = (line, message) => {
		into.issues.push({ file: name, line, message });
	};

	const text = readFileSync(file, 'utf8');
	let imports;

	try {
		imports = collect_imports(file, text);
	} catch (error) {
		report(1, `Could not parse imports: ${String(error)}`);

		return;
	}

	if (!vendored_paths.some((prefix) => name.startsWith(prefix))) {
		for (const issue of naming_issues(file, text))
			report(issue.line, issue.message);

		for (const line of nested_ternary_lines(file, text))
			report(line, nested_ternary_message);

		into.too_long.push(...oversized(name, text));
		into.owned.push(name);
	}

	if (
		in_runes_scope(name) &&
		!effect_exempt.some((entry) => entry.path === name)
	) {
		for (const line of effect_lines(file, text))
			report(line, no_effect_message);
	}

	if (
		in_composer_scope(name) &&
		!test_support.test(name) &&
		!composer_button_exempt.some((entry) => entry.path === name)
	) {
		for (const line of button_lines(text))
			report(line, no_button_message);
	}

	check_imports(context, file, imports, report);
}

export function inspect_boundaries(
	root: string,
	size_baseline: SizeBaseline = {},
) {
	const listed = packages_in(root);

	const packages = new Map(
		listed.map((found) => [found.manifest.name, found]),
	);

	const inspected: Inspected = {
		issues: [],
		too_long: [],
		owned: [],
	};

	let source_count = 0;

	for (const found of listed) {
		const { manifest, path } = found;
		const policy = policies.get(manifest.name);

		const manifest_file = relative(
			root,
			resolve(path, 'package.json'),
		);

		if (!policy) {
			inspected.issues.push({
				file: manifest_file,
				line: 1,
				message: `${manifest.name} has no boundary policy; add it to tools/checks/policy.ts.`,
			});
		}

		inspected.issues.push(
			...dependency_issues(manifest, manifest_file, packages),
		);

		const context: PackageContext = {
			root,
			found,
			packages,
			policy,
			dependencies: {
				...manifest.dependencies,
				...manifest.devDependencies,
				...manifest.optionalDependencies,
				...manifest.peerDependencies,
			},
		};

		for (const file of package_files(root, path)) {
			source_count++;
			inspect_file(context, file, inspected);
		}
	}

	const { issues, too_long, owned } = inspected;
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
