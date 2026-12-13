export const product = {
	name: 'svarness',
	tagline: 'An open-source coding agent for the terminal',
	summary:
		'A terminal coding agent built with Svelte and OpenTUI. Pin a file beside the chat and watch the agent edit it.',
	description:
		'svarness is a terminal coding agent built with Svelte and OpenTUI. Inspect diffs, pin files and ask for custom views of your project right in the terminal.',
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
