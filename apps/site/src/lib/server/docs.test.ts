import { load_doc } from '#lib/docs/documents.ts';
import { doc_groups, group_docs } from '#lib/docs/groups.ts';
import { doc_path } from '#lib/docs/links.ts';
import { search_docs } from '#lib/docs/search.ts';
import Review from '$repo/security/README.md';
import { render } from 'svelte/server';
import { describe, expect, it } from 'vite-plus/test';
import {
	doc_headings,
	doc_sections,
	doc_slugs,
	doc_targets,
	docs,
	published_slugs,
} from './docs.ts';
import {
	moved_extension_sections,
	official_extensions,
} from './extensions.ts';

async function rendered(slug: string) {
	const document = await load_doc(slug);

	if (!document) throw new Error(`docs/${slug}.md did not compile`);

	return render(document).body;
}

const hrefs = (html: string) =>
	[...html.matchAll(/<a [^>]*href="([^"]*)"/g)].map(
		([, href = '']) => href,
	);

const ids = (html: string) =>
	new Set([...html.matchAll(/ id="([^"]*)"/g)].map(([, id]) => id));

describe('docs', () => {
	it('are each in one group, and every grouped doc exists', () => {
		const grouped = doc_groups.flatMap(group_docs);

		expect(grouped.length).toBe(new Set(grouped).size);
		expect([...grouped].sort()).toEqual([...doc_slugs].sort());
		expect(docs.map((doc) => doc.slug)).toEqual(grouped);
	});

	it('lists each official package guide under Official extensions', () => {
		const guides = doc_groups
			.filter((group) => group.id === 'official-extensions')
			.flatMap(group_docs)
			.map(doc_path);

		for (const { name, href } of official_extensions())
			expect(guides, name).toContain(href.split('#')[0]);
	});

	it('keeps multi-package install requests and the next command together', () => {
		const collaboration = official_extensions().find(
			({ name }) => name === 'Collaboration',
		);

		expect(collaboration).toMatchObject({
			href: '/docs/agents#rooms',
			packages: ['@svarness/collaboration', '@svarness/agents'],
			prompt: expect.stringContaining('Install Collaboration'),
			next: expect.stringContaining('/room invite'),
		});
	});

	it.each([
		['official-extensions', 'official-extensions'],
		[
			'install-an-npm-extension',
			'installing-extensions#install-an-npm-extension',
		],
		['write-a-custom-extension', 'custom-extensions#add-a-command'],
		['store-a-secret', 'extension-api#store-a-secret'],
		['forms', 'extension-ui#forms'],
		['child-conversations', 'extension-sessions#child-conversations'],
	])('keeps old extension links to #%s working', (id, target) => {
		expect(moved_extension_sections().get(id)).toBe(
			'/docs/' + target,
		);
	});

	it('leave out pages without a description, as the docs tool does', () => {
		expect([...published_slugs].sort()).toEqual(
			[...doc_slugs].sort(),
		);
		expect(doc_slugs).not.toContain('releases');
	});

	it('only link docs that exist', () => {
		for (const slug of doc_slugs)
			for (const target of doc_targets(slug))
				expect(
					[...doc_slugs, 'releases', 'extensions'],
					`${slug} links to ${target}`,
				).toContain(target);
	});

	it('know their headings', () => {
		expect(doc_headings('queue')).toContainEqual({
			id: 'commands-during-a-reply',
			text: 'Commands during a reply',
			depth: 2,
		});
	});

	it('give search every heading with an id to open', () => {
		for (const section of doc_sections)
			expect(Boolean(section.heading)).toBe(Boolean(section.id));
	});
});

it('resolves security evidence from its own directory and guides on the site', () => {
	const links = hrefs(render(Review).body);

	expect(links).toContain('/docs/trust');
	expect(links).toContain('/security/inventory');
	expect(links).toContain(
		'https://github.com/svarness/svarness/blob/main/security/pilot.md#optional-decision-record',
	);
	expect(links).toContain(
		'https://github.com/svarness/svarness/security/advisories/new',
	);
});

describe('docs search', () => {
	const install = 'installation-with-npx-and-nodejs';
	const model = 'choose-a-model-and-save-a-default';

	it.each([
		['install', 'getting-started', install],
		['npx', 'getting-started', install],
		['--demo', 'getting-started', 'try-the-offline-demo'],
		['What does !! do?', 'shell', 'from-the-composer'],
		['Which extensions can I install?', 'official-extensions', ''],
		['node 26.4', 'getting-started', install],
		['trust and permissions', 'settings', 'trust-and-permissions'],
		[
			'voice input',
			'official-extensions',
			'talk-voice-input-and-dictation',
		],
		[
			'Can I use voice input hands-free?',
			'official-extensions',
			'talk-voice-input-and-dictation',
		],
		['add a command', 'custom-extensions', 'add-a-command'],
		['Can I dictate messages instead of typing?', 'talk', ''],
		['dictate messages', 'talk', ''],
		['How do I change my model?', 'providers', model],
		['another provider', 'providers', model],
	])('ranks the relevant section first for %s', (query, slug, id) => {
		const [first] = search_docs(doc_sections, query, 1);

		expect(first?.section).toMatchObject({ slug, id });
	});
});

describe('every doc page', () => {
	it.each(doc_slugs)(
		'%s renders, and its links resolve',
		async (slug) => {
			const html = await rendered(slug);

			expect(html).toMatch(/<h1[ >]/);

			for (const href of hrefs(html)) {
				if (/^(https?:|mailto:)/.test(href)) continue;

				const [path = '', hash = ''] = href.split('#');

				if (!path) {
					expect(ids(html), `${slug} links to #${hash}`).toContain(
						hash,
					);
					continue;
				}

				const target = /^\/docs\/([a-z0-9-]+)$/.exec(path)?.[1];

				expect(doc_slugs, `${slug} links to ${href}`).toContain(
					target,
				);

				if (hash && target)
					expect(
						ids(await rendered(target)),
						`${slug} links to ${href}`,
					).toContain(hash);
			}
		},
	);
});
