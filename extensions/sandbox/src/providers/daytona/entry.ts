import type { ProviderEntry } from '@svarness/domain/extension-sandbox';

export const daytona: ProviderEntry = {
	id: 'daytona',
	label: 'Daytona',
	needs: 'A Daytona API key; usage is billed by Daytona per second.',
	key: { format: 'API key from app.daytona.io' },
	image: 'snapshot',
	image_required: false,
	networks: ['open', 'none', 'allow'],
	check_sites: () => undefined,
	sizes: false,
	load: async () =>
		(await import('./index.ts')).create_daytona_provider,
};
