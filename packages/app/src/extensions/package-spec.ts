const registry_spec =
	/^npm:((?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*)(?:@(.+))?$/;

const semver =
	/^(\d+\.\d+\.\d+)(?:-([a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)*))?(?:\+[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)*)?$/;

function exact_version(version: string) {
	// npm's semver parser limits the input and the three core numbers.
	if (version.length > 256) return false;

	const match = version.match(semver);

	if (!match) return false;

	const [, core, prerelease] = match;
	const numbers = core.split('.');

	if (!numbers.every((n) => Number.isSafeInteger(Number(n))))
		return false;

	// Only build metadata allows leading zeros on numeric identifiers.
	return !numbers
		.concat(prerelease?.split('.') ?? [])
		.some((part) => /^0\d+$/.test(part));
}

type PackageSpec = { name: string; version?: string };

export function package_spec(text: string): PackageSpec {
	const match = text.match(registry_spec);

	if (!match || match[1].length > 214)
		throw new Error('Expected npm:name or npm:@scope/name.');

	const [, name, version] = match;

	if (name === 'node_modules' || name === 'favicon.ico')
		throw new Error('Reserved npm package name.');

	if (!version) return { name };

	if (!exact_version(version))
		throw new Error('Expected an exact npm version, e.g. 1.2.3.');

	return { name, version };
}
