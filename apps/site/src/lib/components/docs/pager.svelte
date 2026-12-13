<script lang="ts">
	import { doc_path } from '#lib/docs/links.ts';
	import type { DocGroup } from '#lib/docs/types.ts';
	import { docs_copy } from '#lib/messaging.ts';
	import Icon from '../icon.svelte';

	let {
		groups,
		current,
	}: { groups: readonly DocGroup[]; current: string } = $props();

	const docs = $derived(groups.flatMap((group) => group.docs));

	const position = $derived(
		docs.findIndex((doc) => doc.slug === current),
	);

	const previous = $derived(docs[position - 1]);
	const next = $derived(docs[position + 1]);
</script>

<nav aria-label={docs_copy.adjacent}>
	{#if previous}
		<a href={doc_path(previous.slug)} rel="prev">
			<span
				><Icon name="previous" size={15} /> {docs_copy.previous}</span
			>
			{previous.title}
		</a>
	{/if}
	{#if next}
		<a href={doc_path(next.slug)} rel="next">
			<span>{docs_copy.next} <Icon name="next" size={15} /></span>
			{next.title}
		</a>
	{/if}
</nav>

<style>
	nav {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 0.75rem;
		margin-top: 1.5rem;
	}

	a {
		padding: 0.875rem 1rem;
		border: var(--rule);
		border-radius: var(--radius);
		color: var(--heading);
		text-decoration: none;
		font-weight: 600;
		line-height: 1.4;
	}

	a:hover {
		background: var(--surface);
		border-color: var(--accent);
	}

	a[rel='next'] {
		grid-column: 2;
		text-align: right;
	}

	span {
		display: block;
		margin-bottom: 0.375rem;
		font: 0.8125rem var(--font-mono);
		color: var(--accent);
	}

	@media (max-width: 30rem) {
		nav {
			grid-template-columns: 1fr;
		}

		a[rel='next'] {
			grid-column: 1;
		}
	}
</style>
