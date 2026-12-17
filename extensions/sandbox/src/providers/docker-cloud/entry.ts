import type { ProviderEntry } from '@svarness/domain/extension-sandbox';
import { check_docker_sites, docker_sites_note } from './sites.ts';

export const docker_cloud: ProviderEntry = {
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
		(await import('./index.ts')).create_docker_cloud_provider,
};
