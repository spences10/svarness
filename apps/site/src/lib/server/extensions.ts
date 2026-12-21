import { doc_href, doc_path } from '#lib/docs/links.ts';
import {
	doc_headings,
	doc_source,
	published_slugs,
} from '#lib/server/docs.ts';

// The cards and the docs tool use the same package names and prompts.
const guide = 'official-extensions';

function extension_card(section: string) {
	const [heading, install, quote, next] = section
		.trim()
		.split(/\n\n+/)
		.map((block) => block.replace(/\n(?:> )?/g, ' '));

	const match = /^Install \[([^\]]+)\]\(([^)]+)\)/.exec(install);
	const href = match && doc_href(match[2], guide, published_slugs);
	const packages = install?.match(/@svarness\/[\w-]+/g);

	if (
		!match ||
		!href ||
		!packages ||
		!quote?.startsWith('> ') ||
		!next
	)
		throw new Error(
			`Invalid extension in docs/${guide}.md: ${heading}`,
		);

	return {
		name: match[1],
		href,
		packages,
		prompt: quote.slice(2),
		next,
	};
}

export function official_extensions() {
	const sections = doc_source(guide)?.split(/^## /m).slice(1);

	if (!sections?.length)
		throw new Error(`Missing extensions in docs/${guide}.md`);

	return sections.map(extension_card);
}

// Fragments don't reach the server. Send the old guide its new destinations
// at build time so bookmarked API examples still open at the right heading.
export function moved_extension_sections() {
	const moved = new Map([
		['official-extensions', doc_path(guide)],
		[
			'write-a-custom-extension',
			doc_path('custom-extensions') + '#add-a-command',
		],
	]);

	for (const slug of [
		'installing-extensions',
		'extension-api',
		'extension-ui',
		'extension-sessions',
	])
		for (const { id } of doc_headings(slug))
			moved.set(id, `${doc_path(slug)}#${id}`);

	return moved;
}
