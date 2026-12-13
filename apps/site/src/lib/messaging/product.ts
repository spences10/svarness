export const product = {
	name: 'svarness',
	tagline:
		'An open-source coding agent for your terminal and browser',
	summary:
		'Start in your terminal. Pick up the same session in your browser. Inspect diffs, pin live tools and send work to background agents.',
	description:
		'svarness is an open-source coding agent. Share a session between terminal and browser, watch files change and delegate work to background agents.',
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
