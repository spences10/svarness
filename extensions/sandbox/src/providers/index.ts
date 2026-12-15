// Built-in providers. Each module is loaded only when used.
import type { ProviderEntry } from '@svarness/domain/extension-sandbox';
import {
	check_docker_sites,
	docker_sites_note,
} from './docker-cloud/sites.ts';

export type {
	NetworkKind,
	ProviderEntry,
	ProviderOptions,
	SandboxSize,
} from '@svarness/domain/extension-sandbox';

export const sandbox_providers: readonly ProviderEntry[] = [
	{
		id: 'docker-cloud',
		label: 'Docker Cloud Sandboxes',
		needs:
			'A Docker Agentic Platform subscription and a key: <Docker ID>:<access token> with Cloud Sandboxes access.',
		key: {
			format:
				'<Docker ID>:<access token>, the token made with Cloud Sandboxes access',
			check: (key) =>
				/^[^:]+:.+$/.test(key)
					? undefined
					: 'A Docker Cloud key is <Docker ID>:<access token>.',
		},
		image: 'image',
		image_required: true,
		networks: ['open', 'none', 'allow'],
		check_sites: check_docker_sites,
		sites_note: docker_sites_note,
		sizes: true,
		load: async () =>
			(await import('./docker-cloud/index.ts'))
				.create_docker_cloud_provider,
	},
	{
		id: 'daytona',
		label: 'Daytona',
		needs:
			'A Daytona API key; usage is billed by Daytona per second.',
		key: { format: 'API key from app.daytona.io' },
		image: 'snapshot',
		image_required: false,
		networks: ['open', 'none', 'allow'],
		// Daytona's own list format; nothing is checked before create.
		check_sites: () => undefined,
		sizes: false,
		load: async () =>
			(await import('./daytona/index.ts')).create_daytona_provider,
	},
];

/** The provider with this id, or undefined. */
export const find_provider = (id: string) =>
	sandbox_providers.find((entry) => entry.id === id);
