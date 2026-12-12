/**
 * Where the links in the docs lead on the site. The docs are the
 * repository's docs/*.md, which link to each other and to code as
 * relative files, so they also work on GitHub.
 */
import { site } from '#lib/site.ts';

/** The docs folder, from the repository root. */
export const docs_folder = 'docs';

const repository_root = `${site.repository}/blob/main`;

/** A doc's file in the repository. */
export const doc_file = (slug: string) => `${docs_folder}/${slug}.md`;

/** A doc's address. */
export const doc_path = (slug: string) => `/docs/${slug}`;

/** The results of a search, or the empty search page. */
export const search_href = (query: string) =>
	query.trim()
		? `/docs/search?q=${encodeURIComponent(query)}`
		: '/docs/search';

/** The parameter a doc is opened with to show what was searched for. */
export const find_parameter = 'find';

/**
 * A page is a user doc when its front matter has a description; the
 * rest are contributor notes. The same rule as the svarness_docs tool
 * (`list_docs` in packages/model/src/tools/docs.ts).
 */
export const has_description = (source: string) =>
	/^description:\s*\S|^description:\s*\n[ \t]+\S/m.test(
		/^---\r?\n([\s\S]*?)\r?\n---/.exec(source)?.[1] ?? '',
	);

/** The file a link in a doc is to, as a URL under the repository root. */
function linked_file(url: string, from: string) {
	if (url.startsWith('#') || URL.canParse(url)) return undefined;

	return new URL(url, `https://repository/${doc_file(from)}`);
}

/** The slug of a doc in the docs folder, or undefined. */
function docs_slug({ pathname }: URL) {
	const root = `/${docs_folder}/`;
	const slug = pathname.slice(root.length, -'.md'.length);

	return pathname.startsWith(root) &&
		pathname.endsWith('.md') &&
		!slug.includes('/')
		? slug
		: undefined;
}

/** The doc a link in the doc `from` is to, or undefined. */
export function linked_doc(url: string, from: string) {
	const file = linked_file(url, from);

	return file && docs_slug(file);
}

/**
 * What a link written in the doc `from` becomes: another published
 * doc, or the file on GitHub. Undefined keeps the link as written: a
 * heading or a URL.
 */
export function doc_href(
	url: string,
	from: string,
	published: ReadonlySet<string>,
	exists?: (path: string) => boolean,
) {
	const file = linked_file(url, from);

	if (!file) return undefined;
	const doc = docs_slug(file);

	if (doc && published.has(doc))
		return `${doc_path(doc)}${file.hash}`;

	// At compile time, check the local target before it becomes an external link.
	if (exists && !exists(decodeURIComponent(file.pathname.slice(1))))
		throw new Error(
			`${doc_file(from)} links to a missing file: ${url}`,
		);

	return `${repository_root}${file.pathname}${file.hash}`;
}

const fence = /^ *(`{3,}|~{3,})[^\n]*\n[\s\S]*?^ *\1 *$/gm;

/** The docs a doc's markdown links to, each once, in order. */
export function docs_linked_from(source: string, from: string) {
	const targets = source
		.replace(fence, '')
		.matchAll(/\]\(([^)\s]+)\)/g)
		.map(([, url = '']) => linked_doc(url, from))
		.filter((slug) => slug !== undefined);

	return [...new Set(targets)];
}

/**
 * A doc's markdown with every relative link made absolute, for
 * reading away from the site and the repository.
 */
export const with_absolute_links = (
	source: string,
	from: string,
	published: ReadonlySet<string>,
) =>
	source.replace(/\]\(([^)\s]+)\)/g, (link: string, url: string) => {
		const href = doc_href(url, from, published);

		return href ? `](${new URL(href, site.url).href})` : link;
	});
