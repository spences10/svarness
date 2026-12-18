import { doc_href } from '#lib/docs/links.ts';
import { doc_source, published_slugs } from '#lib/server/docs.ts';
import type { PageServerLoad } from './$types';

// Read the same table the agent sees through svarness_docs. The site
// also builds in the host checkout, without any extension sources.
const guide = 'custom-extensions';

function extension_row(row: string) {
	const [, link, names, prompt, next] = row
		.split('|')
		.map((cell) => cell.trim());

	const match = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(link);
	const href = match && doc_href(match[2], guide, published_slugs);
	const packages = names?.match(/@svarness\/[\w-]+/g);

	if (!match || !href || !packages || !prompt || !next)
		throw new Error(`Invalid extension in docs/${guide}.md: ${row}`);

	return { name: match[1], href, packages, prompt, next };
}

export const load = (() => {
	const table = doc_source(guide)
		?.split(/\n\n/)
		.find((block) => block.startsWith('| Extension '));

	if (!table)
		throw new Error(`Missing extension table in docs/${guide}.md`);

	return {
		extensions: table.split('\n').slice(2).map(extension_row),
	};
}) satisfies PageServerLoad;
