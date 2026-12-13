<script lang="ts">
	import SearchField from '#lib/components/docs/search-field.svelte';
	import Icon from '#lib/components/icon.svelte';
	import Seo from '#lib/components/seo.svelte';
	import { doc_path } from '#lib/docs/links.ts';
	import { docs_copy } from '#lib/messaging.ts';
	import { docs_card } from '#lib/og/cards.ts';
	import { docs_data } from '#lib/structured-data.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const [intro, ...topics] = $derived(data.groups);
</script>

<Seo
	card={docs_card}
	data={docs_data}
	title={docs_copy.title}
	description={docs_copy.description}
	path="/docs"
/>

<div class="intro">
	<div>
		<h1>{docs_copy.title}</h1>
		<p>{docs_copy.description}</p>
	</div>
	<SearchField />
</div>

{#if intro}
	<nav class="guides" aria-label={intro.title}>
		{#each intro.docs as doc (doc.slug)}
			<a href={doc_path(doc.slug)}>
				<strong
					><span
						><Icon
							size={25}
							name={doc.slug === 'examples' ? 'code' : 'terminal'}
						/></span
					>{doc.title}</strong
				>
				{doc.description}
			</a>
		{/each}
	</nav>
{/if}

<nav class="topics" aria-label={docs_copy.nav_label}>
	{#each topics as group (group.title)}
		<section>
			<h2>{group.title}</h2>
			<ul>
				{#each group.docs as doc (doc.slug)}
					<li><a href={doc_path(doc.slug)}>{doc.title}</a></li>
				{/each}
			</ul>
		</section>
	{/each}
</nav>

<style>
	.intro,
	nav {
		display: grid;
		gap: clamp(1rem, 3vw, 2.5rem);
		grid-template-columns: repeat(2, minmax(0, 1fr));
	}

	.intro {
		align-items: center;
		margin-block: 0.75rem 2rem;
	}

	h1 {
		color: var(--heading);
		font-size: clamp(2.5rem, 5vw, 3.5rem);
		line-height: 1;
		letter-spacing: -0.045em;
	}

	p {
		max-width: 46ch;
		margin-top: 0.875rem;
		font-size: 1.125rem;
		color: var(--secondary);
	}

	a {
		display: block;
		color: var(--text);
		text-decoration: none;
	}

	.guides a {
		padding: clamp(1.125rem, 2.5vw, 1.75rem);
		border: var(--rule);
		border-radius: var(--radius);
		background: var(--surface);
		color: var(--secondary);
	}

	.guides a:hover {
		border-color: var(--accent);
	}

	strong {
		display: flex;
		align-items: center;
		gap: 0.75rem;
		margin-bottom: 0.5rem;
		font-size: 1.375rem;
		line-height: 1.3;
		color: var(--heading);
	}

	span {
		display: flex;
		color: var(--link);
	}

	.topics {
		margin-top: clamp(2rem, 4vw, 3rem);
		grid-template-columns: repeat(3, minmax(0, 1fr));
	}

	section {
		border-top: var(--rule);
		padding-top: 1.25rem;
	}

	h2 {
		font: 600 1rem/1.5 var(--font-mono);
		color: var(--heading);
	}

	ul {
		list-style: none;
		padding: 0;
		margin-top: 0.5rem;
	}

	li a {
		padding-block: 0.375rem;
	}

	li a:hover {
		text-decoration: underline;
		color: var(--link);
	}

	@media (max-width: 56rem) {
		.topics {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
	}

	@media (max-width: 40rem) {
		.intro,
		.guides,
		.topics {
			grid-template-columns: minmax(0, 1fr);
		}

		li a {
			padding-block: 0.625rem;
		}
	}
</style>
