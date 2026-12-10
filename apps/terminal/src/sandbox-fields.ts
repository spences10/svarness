import {
	parse_sandbox_settings,
	type ProbeResults,
	type SandboxSettings,
} from '@svarness/sandbox';
import type { Field, Settings } from './settings.svelte.ts';

// What the Sandbox panel needs of the probes (extensions/sandbox/probes.svelte.ts).
export type SandboxProbeView = {
	probes: {
		running: boolean;
		results: ProbeResults;
		soon(): void;
	};
};

export type SandboxChoice =
	| 'sandbox_size'
	| 'sandbox_network'
	| 'sandbox_limit'
	| 'sandbox_life'
	| 'sandbox_probe'
	| 'sandbox_user_files';

export type SandboxText =
	| 'sandbox_providers'
	| 'sandbox_images'
	| 'sandbox_sites';

// The sandbox rows of the settings panel. What they become for the
// providers: parse_sandbox_settings (packages/sandbox/src/setup/settings.ts).
export const sandbox_fields: readonly Field[] = [
	{
		key: 'sandbox_providers',
		label: 'Sandbox providers',
		hint: 'Providers agents may run in, comma-separated ids (daytona). Empty: every provider with a key from /sandbox key.',
		kind: 'text',
		placeholder: 'all with a key',
	},
	{
		key: 'sandbox_images',
		label: 'Sandbox images',
		hint: 'The images or snapshots a sandbox starts from, as provider=name, comma-separated; name a provider again for another (docker-cloud=node:22, docker-cloud=node:20). The first that passed its probe is used. The probe checks for git and tar, which the hand-in needs. Docker Cloud has no default image, so it is not offered until one is listed.',
		kind: 'text',
		placeholder: 'none: Docker Cloud not offered',
	},
	{
		key: 'sandbox_size',
		label: 'Sandbox size',
		hint: 'CPUs and memory for providers that take a size. Daytona sandboxes get their snapshot’s.',
		kind: 'choice',
		options: [
			{ value: 'default', label: 'Provider default' },
			{ value: '1', label: '1 CPU, 2 GiB' },
			{ value: '2', label: '2 CPUs, 4 GiB' },
			{ value: '4', label: '4 CPUs, 8 GiB' },
			{ value: '8', label: '8 CPUs, 16 GiB' },
		],
	},
	{
		key: 'sandbox_network',
		label: 'Sandbox network',
		hint: 'What a sandboxed agent may reach: the provider’s default access, nothing, or only Sandbox sites. A provider that cannot keep it is not offered.',
		kind: 'choice',
		options: [
			{ value: 'open', label: 'Open' },
			{ value: 'none', label: 'None' },
			{ value: 'allow', label: 'Allowed sites' },
		],
	},
	{
		key: 'sandbox_sites',
		label: 'Sandbox sites',
		hint: 'With Allowed sites: domains a sandbox may reach, comma-separated (*.npmjs.org, github.com). Empty is none. Docker Cloud takes plain host names, each exact: github.com does not allow api.github.com.',
		kind: 'text',
		placeholder: 'none',
	},
	{
		key: 'sandbox_limit',
		label: 'Sandboxes at once',
		hint: 'Most sandboxes open at the same time, across providers. No cap: Agents at once bounds them. Each one is billed by its provider while it runs.',
		kind: 'choice',
		options: [
			{ value: 'off', label: 'No cap' },
			...['1', '2', '4', '8'].map((n) => ({
				value: n,
				label: n === '1' ? '1 sandbox' : n + ' sandboxes',
			})),
		],
	},
	{
		key: 'sandbox_life',
		label: 'Sandbox longest life',
		hint: 'A sandbox is stopped this long after it opens, whatever its agent is doing. Provider default: Docker Cloud stops it after 24 hours, Daytona after 15 idle minutes. Its files stay until it is deleted.',
		kind: 'choice',
		options: [
			{ value: 'provider', label: 'Provider default' },
			{ value: '1', label: '1 hour' },
			{ value: '4', label: '4 hours' },
			{ value: '24', label: '24 hours' },
		],
	},
	{
		key: 'sandbox_probe',
		label: 'Sandbox probe',
		hint: 'When to open a throwaway sandbox from each listed image to see what it has (billed by the provider, a few seconds each). On change: when an image is first listed or its provider’s key changes. /sandbox probe runs one now. Off: images are used unprobed.',
		kind: 'choice',
		options: [
			{ value: 'off', label: 'Off' },
			{ value: 'change', label: 'On change' },
			{ value: 'daily', label: 'Daily' },
			{ value: 'weekly', label: 'Weekly' },
		],
	},
	{
		key: 'sandbox_user_files',
		label: 'Sandbox user files',
		hint: 'On copies your skills and instruction files from outside the repository (~/.agents, and AGENTS.md in folders above it) into a sandbox, so the agent can read what its prompt names. They go to the provider; the secrets denylist applies, but a key in a file it does not name is copied. Off (the default): only the repository goes in.',
		kind: 'choice',
		options: [
			{ value: 'on', label: 'On' },
			{ value: 'off', label: 'Off' },
		],
	},
];

// The row F2 shows for them; Enter opens the Sandbox panel, Esc comes back.
export const sandbox_row = {
	key: 'sandbox',
	label: 'Sandbox',
	hint: 'Providers, images, size, network, sites, limits and the image probe.',
	kind: 'group',
} as const;

// The one default of Sandbox user files.
export const default_sandbox_user_files = 'off';

// What building the sandbox providers takes from the settings.
export const sandbox_settings = (
	settings: Settings,
): SandboxSettings =>
	parse_sandbox_settings({
		providers: settings.sandbox_providers,
		images: settings.sandbox_images,
		size: settings.sandbox_size,
		network: settings.sandbox_network,
		sites: settings.sandbox_sites,
		limit: settings.sandbox_limit,
		life: settings.sandbox_life,
		probe: settings.sandbox_probe,
		user_files: settings.sandbox_user_files,
	});
