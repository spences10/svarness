<script lang="ts">
	import DocOutline from '#lib/components/docs/outline.svelte';
	import DocPager from '#lib/components/docs/pager.svelte';
	import DocSidebar from '#lib/components/docs/sidebar.svelte';
	import Icon from '#lib/components/icon.svelte';
	import Seo from '#lib/components/seo.svelte';
	import { highlight_search } from '#lib/docs/highlight.ts';
	import {
		doc_file,
		doc_path,
		find_parameter,
	} from '#lib/docs/links.ts';
	import { docs_copy } from '#lib/messaging.ts';
	import { doc_card } from '#lib/og/cards.ts';
	import { site } from '#lib/site.ts';
	import { doc_data } from '#lib/structured-data.ts';
	import { beforeNavigate } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const path = $derived(doc_path(data.doc.slug));
	const markdown = $derived(`${path}.md`);
	const has_outline = $derived(data.headings.length > 1);

	const group = $derived(
		data.groups.find(({ docs }) =>
			docs.some((doc) => doc.slug === data.doc.slug),
		),
	);

	const source = $derived(
		`${site.repository}/blob/main/${doc_file(data.doc.slug)}`,
	);

	let open = $state<'docs' | 'outline' | null>(null);

	beforeNavigate(() => (open = null));

	/** Keep source lists in the document and visible to full-text searches. */
	function fold_sources(article: HTMLElement) {
		if (page.url.searchParams.has(find_parameter)) return;

		const folded: HTMLDetailsElement[] = [];

		for (const paragraph of article.querySelectorAll(':scope > p')) {
			if (
				!/^Sources?:/.test(paragraph.textContent.trimStart()) ||
				!paragraph.querySelector('a')
			)
				continue;

			const details = document.createElement('details');
			const summary = document.createElement('summary');

			summary.textContent = 'Source files';
			paragraph.replaceWith(details);
			details.append(summary, paragraph);
			folded.push(details);
		}

		return () => {
			for (const details of folded)
				details.replaceWith(details.lastElementChild!);
		};
	}

	/** Shows what a search found here, until the next page. */
	function show_found(article: Element) {
		const { hash } = page.url;

		return highlight_search(
			article,
			page.url.searchParams.get(find_parameter) ?? '',
			decodeURIComponent(hash.slice(1)),
		);
	}
</script>

<Seo
	title={data.doc.title}
	description={data.doc.description}
	{path}
	{markdown}
	card={doc_card(data.doc)}
	data={doc_data(data.doc)}
/>

<div class="doc">
	<div class="toggles">
		{#each ['docs', 'outline'] as const as panel (panel)}
			{#if panel === 'docs' || has_outline}
				<button
					type="button"
					aria-expanded={open === panel}
					aria-controls={panel}
					onclick={() => (open = open === panel ? null : panel)}
				>
					{panel === 'docs'
						? docs_copy.open_menu
						: docs_copy.on_this_page}
					<span><Icon name="disclose" size={16} /></span>
				</button>
			{/if}
		{/each}
	</div>
	<aside id="docs" class={{ open: open === 'docs' }}>
		<DocSidebar groups={data.groups} current={data.doc.slug} />
	</aside>
	{#if has_outline}
		<aside id="outline" class={{ open: open === 'outline' }}>
			{#key data.doc.slug}
				<DocOutline headings={data.headings} />
			{/key}
		</aside>
	{/if}
	<div class="body">
		<p class="path">
			<a href={resolve('/docs')}>{docs_copy.index}</a>
			{#if group}<span aria-hidden="true">/</span>{group.title}{/if}
		</p>
		{#key data.doc.slug}
			<article
				class="prose"
				{@attach fold_sources}
				{@attach show_found}
			>
				<data.document />
			</article>
		{/key}
		<p class="after">
			<a href={source}>{docs_copy.source}</a>
			<a href={markdown} data-sveltekit-reload>{docs_copy.markdown}</a
			>
		</p>
		<DocPager groups={data.groups} current={data.doc.slug} />
	</div>
</div>

<style>
	.doc {
		display: grid;
		grid-template-columns: 14rem minmax(0, 1fr) 13rem;
		column-gap: clamp(2rem, 3.5vw, 3rem);
	}

	.body {
		grid-area: 1 / 2;
		min-width: 0;
		max-width: var(--measure);
	}

	aside {
		position: sticky;
		top: calc(var(--header-height) + 1.5rem);
		align-self: start;
		max-height: calc(100dvh - var(--header-height) - 3rem);
		overflow-y: auto;
		scrollbar-width: thin;
		padding: 0.25rem;
	}

	.path,
	.after {
		display: flex;
		flex-wrap: wrap;
		gap: 0.75rem;
		font: 0.8125rem/1.5 var(--font-mono);
		color: var(--muted);
	}

	.path {
		margin-bottom: 1rem;
	}

	.after {
		gap: 1.5rem;
		margin-top: 3rem;
		padding-top: 1.25rem;
		border-top: var(--rule);
	}

	a {
		color: inherit;
	}

	a:hover {
		color: var(--accent);
	}

	.toggles {
		display: none;
	}

	@media (max-width: 72rem) {
		.doc {
			grid-template-columns: 14rem minmax(0, 1fr);
			row-gap: 1.25rem;
		}

		#docs {
			grid-row: 1 / span 3;
		}

		.body {
			grid-area: auto;
		}

		.toggles:has([aria-controls='outline']) {
			display: flex;
		}

		button {
			padding: 0.75rem 0;
			background: transparent;
			color: var(--text);
			border: 0;
			border-bottom: var(--rule);
			font: 0.8125rem var(--font-mono);
			cursor: pointer;
		}

		button span,
		button:hover,
		button[aria-expanded='true'] {
			color: var(--accent);
		}

		button[aria-expanded='true'] :global(svg) {
			transform: rotate(180deg);
		}

		[aria-controls='docs'],
		#outline:not(.open) {
			display: none;
		}

		#outline {
			position: static;
		}
	}

	@media (max-width: 52rem) {
		.doc {
			grid-template-columns: minmax(0, 1fr);
		}

		.toggles {
			display: flex;
			justify-content: space-between;
		}

		[aria-controls='docs'] {
			display: block;
		}

		#docs {
			grid-row: auto;
			position: static;
		}

		#docs:not(.open) {
			display: none;
		}
	}
</style>
