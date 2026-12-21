import type { Listing } from '#lib/extensions.ts';
import { browser } from '$app/env';
import type { PageLoad } from './$types';

async function refresh(
	fetch: typeof globalThis.fetch,
	snapshot: Listing[],
) {
	try {
		const response = await fetch('/api/extensions');

		if (response.ok) {
			const listings: Listing[] = await response.json();

			if (listings.length) return listings;
		}
	} catch {
		// Keep the prerendered catalogue if the Worker is unreachable.
	}

	return snapshot;
}

// Don't block hydration or navigation on the live catalogue.
export const load = (({ data, fetch }) => ({
	...data,
	latest: browser ? refresh(fetch, data.listings) : null,
})) satisfies PageLoad;
