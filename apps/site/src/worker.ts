import { discover_extensions } from './lib/server/registry.ts';

type Bindings = {
	EXTENSIONS: {
		get(key: string): Promise<string | null>;
		put(key: string, value: string): Promise<void>;
	};
	ASSETS: { fetch(request: Request): Promise<Response> };
};

const key = 'catalogue';

export default {
	async scheduled(
		_event: { cron: string },
		{ EXTENSIONS }: Bindings,
	) {
		const listings = await discover_extensions();
		await EXTENSIONS.put(key, JSON.stringify(listings));
	},

	async fetch(request: Request, { EXTENSIONS, ASSETS }: Bindings) {
		if (new URL(request.url).pathname !== '/api/extensions')
			return ASSETS.fetch(request);

		const catalogue = await EXTENSIONS.get(key).catch((error) => {
			console.warn(
				'Could not read the extension catalogue from KV:',
				error,
			);

			return null;
		});

		// The prerendered SvelteKit endpoint is available even before the first cron run.
		if (!catalogue) {
			const asset = await ASSETS.fetch(request);
			const response = new Response(asset.body, asset);
			response.headers.set('Content-Type', 'application/json');

			return response;
		}

		return new Response(catalogue, {
			headers: {
				'Content-Type': 'application/json',
				'Cache-Control': 'public, max-age=300',
			},
		});
	},
};
