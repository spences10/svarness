/**
 * schema.org descriptions of the site's pages: what search engines and
 * answer engines read to know what a page is about. svead's SchemaOrg
 * writes them into the page as JSON-LD.
 */
import { doc_path } from '#lib/docs/links.ts';
import type { DocLink } from '#lib/docs/types.ts';
import { docs_copy, product } from '#lib/messaging.ts';
import { absolute_url, site } from '#lib/site.ts';
import type {
	BreadcrumbList,
	Person,
	SoftwareApplication,
	TechArticle,
	WebSite,
} from 'schema-dts';

const author = {
	'@type': 'Person',
	name: 'Scott Spence',
	url: 'https://github.com/spences10',
} satisfies Person;

export const website_data = {
	'@type': 'WebSite',
	name: product.name,
	url: site.url,
	description: product.description,
	inLanguage: site.language,
} satisfies WebSite;

/** svarness itself, for the landing page. No price or rating is claimed. */
export const software_data = {
	'@type': 'SoftwareApplication',
	name: product.name,
	url: site.url,
	description: product.description,
	applicationCategory: 'DeveloperApplication',
	operatingSystem: 'Linux, macOS, Windows',
	softwareRequirements: 'Node 26.4 or later',
	installUrl: site.npm,
	downloadUrl: site.npm,
	sameAs: [site.repository, site.npm],
	license: 'https://opensource.org/license/mit',
	author,
} satisfies SoftwareApplication;

const crumbs = (items: readonly { name: string; path: string }[]) =>
	({
		'@type': 'BreadcrumbList',
		itemListElement: items.map((item, index) => ({
			'@type': 'ListItem' as const,
			position: index + 1,
			name: item.name,
			item: absolute_url(item.path),
		})),
	}) satisfies BreadcrumbList;

/** The docs index, under the site. */
export const docs_data = crumbs([
	{ name: product.name, path: '/' },
	{ name: docs_copy.title, path: '/docs' },
]);

/** A doc: the article and where it sits on the site. */
export const doc_data = (doc: DocLink) => [
	{
		'@type': 'TechArticle',
		headline: doc.title,
		description: doc.description,
		url: absolute_url(doc_path(doc.slug)),
		inLanguage: site.language,
		author,
		about: { '@type': 'SoftwareApplication', name: product.name },
		encoding: {
			'@type': 'MediaObject',
			encodingFormat: 'text/markdown',
			contentUrl: absolute_url(`${doc_path(doc.slug)}.md`),
		},
	} satisfies TechArticle,
	crumbs([
		{ name: product.name, path: '/' },
		{ name: docs_copy.title, path: '/docs' },
		{ name: doc.title, path: doc_path(doc.slug) },
	]),
];
