export const product = {
	name: 'svarness',
	tagline:
		'Yes, another coding harness. This one is built with Svelte.',
	/** The line under the lockup, as the README hero has it. */
	summary:
		'A coding harness built with Svelte, for your terminal and your browser.',
	description:
		'svarness is a small coding harness built with Svelte 5 and OpenTUI, in your terminal and your browser, on any model you bring. A side project that grew; it borrows a lot from Pi.',
	install: 'npx svarness',
	demo: 'npx svarness --demo',
} as const;

/** The package managers that can launch it, and the command each uses to run a package. */
export const launchers = [
	{ id: 'npm', runner: 'npx' },
	{ id: 'pnpm', runner: 'pnpx' },
	{ id: 'bun', runner: 'bunx' },
] as const;

export type PackageManager = (typeof launchers)[number]['id'];

export const default_package_manager: PackageManager = 'npm';

/** `pnpx svarness --demo` from `pnpm` and `--demo`. */
export function launch_command(manager: PackageManager, args = '') {
	const { runner } = launchers.find(
		(item) => item.id === manager,
	) ?? { runner: 'npx' };

	return [runner, product.name, args].filter(Boolean).join(' ');
}
