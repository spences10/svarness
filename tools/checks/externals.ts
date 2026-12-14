import { isBuiltin } from 'node:module';
import { external_owners, type PackagePolicy } from './policy.ts';

/** Runtime built-ins, including bare Node module names. */
export function is_runtime_builtin(specifier: string) {
	return (
		isBuiltin(specifier) ||
		specifier === 'bun' ||
		specifier.startsWith('bun:')
	);
}

/** The npm package a bare import specifier refers to. */
export function package_of(specifier: string) {
	const parts = specifier.split('/');

	return specifier.startsWith('@')
		? parts.slice(0, 2).join('/')
		: parts[0]!;
}

/** Why `importer` may not use third-party `name`, or undefined. */
export function external_violation(
	importer: string,
	name: string,
	production_policy: PackagePolicy | undefined,
) {
	if (production_policy?.no_external_dependencies)
		return `${importer} must not use external package ${name} in production.`;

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
