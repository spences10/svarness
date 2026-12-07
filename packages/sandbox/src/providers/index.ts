// Every sandbox provider. Adding one is a folder under providers/ and a
// line here. Each loads its module only when it is used, so a provider's
// SDK is not loaded for anyone who does not pick it.
import type { SandboxProvider } from '../types';

// What svarness gives every provider. Keys and settings come with #138.
export type ProviderOptions = {
	/** A folder on this machine the provider may keep state in. */
	folder: string;
};

export type ProviderEntry = {
	readonly id: string;
	readonly label: string;
	/** What the user needs before it works. */
	readonly needs: string;
	load(): Promise<(options: ProviderOptions) => SandboxProvider>;
};

export const sandbox_providers: readonly ProviderEntry[] = [
	{
		id: 'fake',
		label: 'Offline (tests and demo)',
		needs: 'Nothing; commands run on this machine, not isolated.',
		load: async () => (await import('./fake')).create_fake_provider,
	},
	{
		id: 'docker-cloud',
		label: 'Docker Cloud Sandboxes',
		needs:
			'A Docker Agentic Platform subscription and a key: <Docker ID>:<access token> with Cloud Sandboxes access.',
		load: async () =>
			(await import('./docker-cloud')).create_docker_cloud_provider,
	},
	{
		id: 'daytona',
		label: 'Daytona',
		needs:
			'A Daytona API key; usage is billed by Daytona per second.',
		load: async () =>
			(await import('./daytona')).create_daytona_provider,
	},
];

/** The provider with this id, or undefined. */
export const find_provider = (id: string) =>
	sandbox_providers.find((entry) => entry.id === id);
