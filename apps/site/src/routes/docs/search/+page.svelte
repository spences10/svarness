<script lang="ts">
	import Marked from '#lib/components/docs/marked.svelte';
	import SearchField from '#lib/components/docs/search-field.svelte';
	import Icon from '#lib/components/icon.svelte';
	import Seo from '#lib/components/seo.svelte';
	import { search_href } from '#lib/docs/links.ts';
	import { search_docs, section_href } from '#lib/docs/search.ts';
	import { doc_search_sections } from '#lib/docs/sections.svelte.ts';
	import { docs_copy } from '#lib/messaging.ts';
	import { docs_card } from '#lib/og/cards.ts';
	import { browser } from '$app/env';
	import { afterNavigate, snapshot } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { onMount } from 'svelte';

	const copy = docs_copy.search;
	const most_hits = 30;

	// The page is built ahead, when there is no query to read.
	let query = $derived(
		browser ? (page.url.searchParams.get('q') ?? '') : '',
	);

	// Back from a result restores even a search opened without pressing Enter.
	snapshot({
		capture: () => query,
		restore: (value) => (query = value),
	});

	afterNavigate(({ to, type }) => {
		if (type !== 'popstate' && to?.url.hash === '#search')
			document.getElementById('search')?.focus();
	});

	const hits = $derived(
		search_docs(doc_search_sections.all, query, most_hits + 1),
	);

	const summary = $derived.by(() => {
		if (doc_search_sections.progress === 'failed') return copy.failed;

		if (!query.trim()) return copy.type;

		if (doc_search_sections.progress !== 'ready') return copy.loading;

		return copy.found(
			Math.min(hits.length, most_hits),
			hits.length > most_hits,
		);
	});

	onMount(() => void doc_search_sections.load());
</script>

<Seo
	card={docs_card}
	title={copy.title}
	description={copy.description}
	path="/docs/search"
/>

<div class="search">
	<a class="index" href={resolve('/docs')}
		><Icon name="previous" size={16} /> {docs_copy.index}</a
	>
	<h1>{copy.title}</h1>
	<SearchField {query} onquery={(value) => (query = value)} />
	<p class="summary" role="status">{summary}</p>
	{#if !query.trim() && doc_search_sections.progress !== 'failed'}
		<div class="suggestions">
			{#each copy.suggestions as suggestion (suggestion)}
				<a href={search_href(suggestion)}>{suggestion}</a>
			{/each}
		</div>
	{:else if hits.length}
		<ol>
			{#each hits.slice(0, most_hits) as { section, excerpt } (section.slug)}
				<li>
					<a href={section_href(section, query)}>
						<strong>
							<Marked text={section.title} {query} />
							{#if section.heading}
								› <Marked text={section.heading} {query} />
							{/if}
						</strong>
						<Marked text={excerpt} {query} />
					</a>
				</li>
			{/each}
		</ol>
	{/if}
</div>

<style>
	.search {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 1.25rem;
		max-width: 48rem;
		margin-inline: auto;
	}

	.index {
		justify-self: start;
		font: 0.875rem var(--font-mono);
		color: var(--secondary);
	}

	h1 {
		font-size: clamp(2rem, 4vw, 2.75rem);
		letter-spacing: -0.04em;
		line-height: 1.2;
		color: var(--heading);
	}

	.summary {
		font-size: 0.9375rem;
		color: var(--secondary);
	}

	.suggestions {
		display: flex;
		flex-wrap: wrap;
		gap: 0.75rem;
	}

	.suggestions a {
		padding: 0.75rem;
		border: var(--rule);
		border-radius: var(--radius);
		font: 0.875rem var(--font-mono);
		text-decoration: none;
	}

	.suggestions a:hover {
		background: var(--surface);
		border-color: var(--accent);
	}

	ol {
		padding: 0;
		list-style: none;
	}

	li a {
		display: block;
		padding-block: 1.25rem;
		border-top: var(--rule);
		color: var(--secondary);
		text-decoration: none;
	}

	strong {
		display: block;
		margin-bottom: 0.375rem;
		font: 600 1rem/1.5 var(--font-mono);
		color: var(--heading);
	}

	li a:hover strong,
	.index:hover {
		color: var(--link);
		text-decoration: underline;
	}
</style>
