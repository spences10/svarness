<script lang="ts">
	import Marked from '#lib/components/docs/marked.svelte';
	import Seo from '#lib/components/seo.svelte';
	import { docs_card } from '#lib/og/cards.ts';
	import { search_href } from '#lib/docs/links.ts';
	import { search_docs, section_href } from '#lib/docs/search.ts';
	import { doc_search_sections } from '#lib/docs/sections.svelte.ts';
	import { docs_copy } from '#lib/messaging.ts';
	import { browser } from '$app/env';
	import { afterNavigate, goto } from '$app/navigation';
	import { page } from '$app/state';
	import { onMount } from 'svelte';

	const copy = docs_copy.search;
	const most_hits = 30;

	/** What is typed, until another search is opened by its address. */
	let typed = $state<string | null>(null);

	afterNavigate(() => (typed = null));

	// The page is built ahead, when there is no query to read.
	const asked = $derived(
		browser ? (page.url.searchParams.get('q') ?? '') : '',
	);

	const query = $derived(typed ?? asked);

	const hits = $derived(
		search_docs(doc_search_sections.all, query, most_hits),
	);

	const summary = $derived.by(() => {
		if (doc_search_sections.progress === 'failed') return copy.failed;

		if (!query.trim()) return copy.type;

		if (doc_search_sections.progress !== 'ready') return copy.loading;

		return copy.found(hits.length, hits.length === most_hits);
	});

	onMount(() => void doc_search_sections.load());

	/** Results follow what is typed; Enter puts it in the address. */
	function on_submit(event: SubmitEvent) {
		event.preventDefault();
		void goto(search_href(query), { replaceState: true });
	}
</script>

<Seo
	card={docs_card}
	title={copy.title}
	description={copy.description}
	path="/docs/search"
/>

<div class="search">
	<h1>{copy.title}</h1>
	<form onsubmit={on_submit}>
		<input
			type="search"
			name="q"
			value={query}
			placeholder={copy.placeholder}
			aria-label={copy.open}
			oninput={(event) => (typed = event.currentTarget.value)}
		/>
	</form>
	<p class="summary" aria-live="polite">{summary}</p>
	<ol>
		{#each hits as { section, excerpt } (section.slug)}
			<li>
				<a href={section_href(section, query)}>
					<Marked text={section.title} {query} />
					{#if section.heading}
						› <Marked text={section.heading} {query} />
					{/if}
				</a>
				<p><Marked text={excerpt} {query} /></p>
			</li>
		{/each}
	</ol>
</div>

<style>
	.search {
		display: grid;
		gap: 1.25rem;
		max-width: var(--measure);
	}

	h1 {
		font-family: var(--font-mono);
		font-size: 2rem;
		font-weight: 600;
		color: var(--heading);
	}

	input {
		width: 100%;
		padding: 0.75rem 0.875rem;
		font: inherit;
		font-family: var(--font-mono);
		font-size: 0.9375rem;
		color: var(--text);
		background: var(--surface);
		border: 1px solid var(--border);
		border-radius: 4px;
	}

	.summary {
		font-size: 0.875rem;
		color: var(--muted);
	}

	ol {
		display: grid;
		gap: 1.5rem;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	li a {
		font-family: var(--font-mono);
		font-size: 0.9375rem;
		font-weight: 500;
		text-decoration: none;
	}

	li a:hover {
		text-decoration: underline;
	}

	li p {
		margin-top: 0.25rem;
		font-size: 0.875rem;
		color: var(--muted);
	}
</style>
