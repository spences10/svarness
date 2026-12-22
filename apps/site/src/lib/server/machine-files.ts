import { doc_path } from '#lib/docs/links.ts';
import { chrome_copy, docs_copy, product } from '#lib/messaging.ts';
import { absolute_url, site } from '#lib/site.ts';
import { docs } from './docs.ts';
import { doc_markdown } from './markdown.ts';

const xml_escapes = new Map([
	['&', '&amp;'],
	['<', '&lt;'],
	['>', '&gt;'],
	['"', '&quot;'],
	["'", '&apos;'],
]);

export const xml_text = (text: string) =>
	text.replace(
		/[&<>"']/g,
		(character) => xml_escapes.get(character) ?? '',
	);

const about = [
	`Install and run: \`${product.install}\` in the project to work on (Node 26.4 or later). \`${product.demo}\` is an offline tour with a scripted model.`,
	`Source: ${site.repository}. Package: ${site.npm}.`,
	`[${chrome_copy.security}](${absolute_url('/security')})`,
];

export function llms_index() {
	return [
		`# ${product.name}`,
		'',
		`> ${product.description}`,
		'',
		...about,
		'',
		`Every doc is also served as markdown at its address plus \`.md\`. All of them in one file: ${absolute_url('/llms-full.txt')}`,
		'',
		`## ${docs_copy.title}`,
		'',
		...docs.map(
			(doc) =>
				`- [${doc.title}](${absolute_url(`${doc_path(doc.slug)}.md`)}): ${doc.description}`,
		),
		'',
	].join('\n');
}

export function llms_full() {
	const documents = docs
		.map((doc) => doc_markdown(doc.slug))
		.filter((text) => text !== undefined);

	return [
		`# ${product.name}: the docs`,
		'',
		`> ${product.description}`,
		'',
		...about,
		'',
		documents.join('\n---\n\n'),
	].join('\n');
}

const sitemap_entry = (path: string) =>
	[
		'\t<url>',
		`\t\t<loc>${xml_text(absolute_url(path))}</loc>`,
		'\t</url>',
	].join('\n');

export function sitemap() {
	return [
		'<?xml version="1.0" encoding="UTF-8"?>',
		'<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
		sitemap_entry('/'),
		sitemap_entry('/about'),
		sitemap_entry('/security'),
		sitemap_entry('/security/inventory'),
		sitemap_entry('/extensions'),
		sitemap_entry('/changelog'),
		sitemap_entry('/docs'),
		...docs.map((doc) => sitemap_entry(doc_path(doc.slug))),
		'</urlset>',
		'',
	].join('\n');
}

export const robots = () =>
	[
		'User-agent: *',
		'Allow: /',
		'',
		`Sitemap: ${absolute_url('/sitemap.xml')}`,
		'',
	].join('\n');
