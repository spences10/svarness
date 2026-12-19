import { official_extensions } from '#lib/server/extensions.ts';
import type { PageServerLoad } from './$types';

export const load = (() => ({
	extensions: official_extensions(),
})) satisfies PageServerLoad;
