import { catalogue_snapshot } from '#lib/server/catalogue.ts';
import { official_extensions } from '#lib/server/extensions.ts';
import type { PageServerLoad } from './$types';

export const load = (async () => ({
	listings: await catalogue_snapshot(),
	extensions: official_extensions(),
})) satisfies PageServerLoad;
