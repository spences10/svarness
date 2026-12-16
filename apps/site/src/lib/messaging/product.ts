export const product = {
	name: 'svarness',
	tagline: 'An extensible AI coding agent for the terminal',
	summary:
		'Replay real tasks from your project. Try different models, remove a step and see what still passes your tests. Save what works as a project skill.',
	description:
		'svarness is an open-source, extensible terminal AI coding agent. Replay tasks, compare models and teams against your tests, and save what works as a project skill.',
	install: 'npx svarness',
	demo: 'npx svarness --demo',
} as const;

/** The package managers that can launch it, and the command each uses to run a package. */
export const launchers = [
	{ id: 'npm', runner: 'npx', global: 'npm install -g' },
	{ id: 'pnpm', runner: 'pnpx', global: 'pnpm add -g' },
	{ id: 'bun', runner: 'bunx', global: 'bun add -g' },
] as const;

export type PackageManager = (typeof launchers)[number]['id'];

export const default_package_manager: PackageManager = 'npm';

const launcher = (manager: PackageManager) =>
	launchers.find((item) => item.id === manager) ?? launchers[0];

/** `pnpx svarness --demo` from `pnpm` and `--demo`. */
export function launch_command(manager: PackageManager, args = '') {
	return [launcher(manager).runner, product.name, args]
		.filter(Boolean)
		.join(' ');
}

/** Adapt the guide's commands, not other tools' npx calls or project scripts. */
export function doc_commands(text: string, manager: PackageManager) {
	if (manager === default_package_manager) return text;
	const { runner, global } = launcher(manager);

	if (text === 'npx') return runner;

	return text
		.replace(/\bnpx(?= svarness@latest\b| and Node\.js\b)/g, runner)
		.replaceAll('npm install -g svarness', `${global} svarness`);
}
