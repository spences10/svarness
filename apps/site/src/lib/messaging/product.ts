export const product = {
	name: 'svarness',
	tagline: 'An extensible AI coding agent for the terminal',
	summary:
		'An open-source AI coding agent for your terminal. Ask it to fix a bug, install an extension or build a command that fits the way you work.',
	description:
		'svarness is an open-source AI coding agent for your terminal. Ask it to build extensions, install tools and turn test results into charts in the chat.',
	install: 'npx svarness',
	demo: 'npx svarness --demo',
} as const;

export function install_prompt(
	{ prompt, packages }: { prompt: string; packages: string[] },
	project = false,
) {
	const scope = project ? ' for this project only' : '';

	return `${prompt} Use ${packages.join(' and ')}${scope}.`;
}

export const launchers = [
	{ id: 'npm', runner: 'npx', global: 'npm install -g' },
	{ id: 'pnpm', runner: 'pnpx', global: 'pnpm add -g' },
	{ id: 'bun', runner: 'bunx', global: 'bun add -g' },
] as const;

export type PackageManager = (typeof launchers)[number]['id'];

export const default_package_manager: PackageManager = 'npm';

const launcher = (manager: PackageManager) =>
	launchers.find((item) => item.id === manager) ?? launchers[0];

export function launch_command(manager: PackageManager, args = '') {
	return [launcher(manager).runner, product.name, args]
		.filter(Boolean)
		.join(' ');
}

export function doc_commands(text: string, manager: PackageManager) {
	if (manager === default_package_manager) return text;
	const { runner, global } = launcher(manager);

	if (text === 'npx') return runner;

	return text
		.replace(/\bnpx(?= svarness@latest\b| and Node\.js\b)/g, runner)
		.replaceAll('npm install -g svarness', `${global} svarness`);
}
