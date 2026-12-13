import manifest from '$repo/apps/terminal/package.json?raw';
import * as v from 'valibot';
import type { PageServerLoad } from './$types';

/** Use the CLI's release and minimum Node version, not the site package's. */
const cli = v.parse(
	v.object({
		version: v.string(),
		engines: v.object({
			node: v.pipe(v.string(), v.startsWith('>=')),
		}),
	}),
	JSON.parse(manifest),
);

export const load: PageServerLoad = () => ({
	version: cli.version,
	minimum_node: cli.engines.node.slice(2),
});
