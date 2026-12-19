import { official_extensions } from '#lib/server/extensions.ts';
import manifest from '$repo/apps/terminal/package.json?raw';
import * as v from 'valibot';
import type { PageServerLoad } from './$types';

const cli = v.parse(
	v.object({
		version: v.string(),
		engines: v.object({
			node: v.pipe(v.string(), v.startsWith('>=')),
		}),
	}),
	JSON.parse(manifest),
);

export const load = (() => ({
	extensions: official_extensions().filter(({ name }) =>
		['Agents', 'Talk', 'Ask User'].includes(name),
	),
	version: cli.version,
	minimum_node: cli.engines.node.slice(2),
})) satisfies PageServerLoad;
