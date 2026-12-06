<script lang="ts">
	import DocOutline from '#lib/components/docs/outline.svelte';
	import Seo from '#lib/components/seo.svelte';
	import { doc_card } from '#lib/og/cards.ts';
	import { doc_data } from '#lib/structured-data.ts';
	import { highlight_search } from '#lib/docs/highlight.ts';
	import {
		doc_file,
		doc_path,
		find_parameter,
	} from '#lib/docs/links.ts';
	import { docs_copy } from '#lib/messaging.ts';
	import { site } from '#lib/site.ts';
	import { page } from '$app/state';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const path = $derived(doc_path(data.doc.slug));
	const markdown = $derived(`${path}.md`);

	const source = $derived(
		`${site.repository}/blob/main/${doc_file(data.doc.slug)}`,
	);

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
	<div class="body">
		<!-- A new doc is a new article, so its marks are its own. -->
		{#key data.doc.slug}
			<article class="prose" {@attach show_found}>
				<data.document />
			</article>
		{/key}
		<p class="after">
			<a href={source}>{docs_copy.source}</a>
			<!-- A file, not a page: the browser loads it itself. -->
			<a href={markdown} data-sveltekit-reload>{docs_copy.markdown}</a
			>
		</p>
	</div>
	{#if data.headings.length > 1}
		<aside>
			{#key data.doc.slug}
				<DocOutline headings={data.headings} />
			{/key}
		</aside>
	{/if}
</div>

<style>
	.doc {
		display: grid;
		grid-template-columns: minmax(0, 1fr) 13rem;
		gap: 3rem;
	}

	.body {
		min-width: 0;
	}

	aside {
		position: sticky;
		top: calc(var(--header-height) + 1.5rem);
		align-self: start;
	}

	.after {
		display: flex;
		gap: 1.5rem;
		max-width: var(--measure);
		margin-top: 3rem;
		padding-top: 1.25rem;
		border-top: 1px solid
			color-mix(in srgb, var(--border) 40%, transparent);
		font-family: var(--font-mono);
		font-size: 0.8125rem;
	}

	.after a {
		color: var(--muted);
	}

	.after a:hover {
		color: var(--text);
	}

	@media (max-width: 72rem) {
		.doc {
			grid-template-columns: minmax(0, 1fr);
		}

		aside {
			display: none;
		}
	}
</style>
