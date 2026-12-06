<script lang="ts">
	import Seo from '#lib/components/seo.svelte';
	import { docs_card } from '#lib/og/cards.ts';
	import { docs_data } from '#lib/structured-data.ts';
	import { doc_path } from '#lib/docs/links.ts';
	import { docs_copy } from '#lib/messaging.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<Seo
	card={docs_card}
	data={docs_data}
	title={docs_copy.title}
	description={docs_copy.description}
	path="/docs"
/>

<div class="index">
	<h1>{docs_copy.title}</h1>
	<p class="lead">{docs_copy.description}</p>
	{#each data.groups as group (group.title)}
		<section>
			<h2>{group.title}</h2>
			<dl>
				{#each group.docs as doc (doc.slug)}
					<div>
						<dt><a href={doc_path(doc.slug)}>{doc.title}</a></dt>
						<dd>{doc.description}</dd>
					</div>
				{/each}
			</dl>
		</section>
	{/each}
</div>

<style>
	.index {
		max-width: var(--measure);
	}

	h1 {
		font-family: var(--font-mono);
		font-size: 2rem;
		font-weight: 600;
		letter-spacing: -0.02em;
		color: var(--heading);
	}

	.lead {
		margin-top: 0.75rem;
		font-size: 1.125rem;
		color: var(--muted);
	}

	section {
		margin-top: 2.5rem;
	}

	h2 {
		font-family: var(--font-mono);
		font-size: 0.875rem;
		font-weight: 500;
		color: var(--muted);
	}

	dl {
		margin: 0.75rem 0 0;
	}

	dl > div {
		padding: 0.75rem 0;
		border-top: 1px solid
			color-mix(in srgb, var(--border) 35%, transparent);
	}

	dt a {
		font-family: var(--font-mono);
		font-size: 0.9375rem;
		font-weight: 500;
		color: var(--text);
		text-decoration: none;
	}

	dt a:hover {
		color: var(--accent);
	}

	dd {
		margin: 0.25rem 0 0;
		color: var(--muted);
	}
</style>
