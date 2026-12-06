<!-- Every doc by group, with a filter and the search. -->
<script lang="ts">
	import { doc_path } from '#lib/docs/links.ts';
	import { doc_matches } from '#lib/docs/search.ts';
	import type { DocGroup } from '#lib/docs/types.ts';
	import { docs_copy } from '#lib/messaging.ts';
	import { resolve } from '$app/paths';

	type Props = {
		groups: readonly DocGroup[];
		/** The path of the page being read. */
		current: string;
	};

	let { groups, current }: Props = $props();

	let filter = $state('');

	const shown = $derived(
		groups.flatMap(({ title, docs }) => {
			const found = docs.filter((doc) => doc_matches(doc, filter));

			return found.length > 0 ? [{ title, docs: found }] : [];
		}),
	);
</script>

<div class="sidebar">
	<input
		bind:value={filter}
		type="search"
		name="filter"
		placeholder={docs_copy.filter}
		aria-label={docs_copy.filter}
	/>
	<a
		class="search"
		href={resolve('/docs/search')}
		aria-current={current === '/docs/search' ? 'page' : undefined}
	>
		{docs_copy.search.open}
	</a>
	<nav aria-label={docs_copy.nav_label}>
		{#each shown as group (group.title)}
			<h2>{group.title}</h2>
			<ul>
				{#each group.docs as doc (doc.slug)}
					{@const href = doc_path(doc.slug)}
					<li>
						<a
							{href}
							aria-current={current === href ? 'page' : undefined}
						>
							{doc.title}
						</a>
					</li>
				{/each}
			</ul>
		{:else}
			<p class="none">{docs_copy.no_match}</p>
		{/each}
	</nav>
</div>

<style>
	.sidebar {
		display: grid;
		gap: 1rem;
		font-size: 0.875rem;
	}

	input {
		width: 100%;
		padding: 0.5rem 0.625rem;
		font: inherit;
		font-family: var(--font-mono);
		font-size: 0.8125rem;
		color: var(--text);
		background: var(--surface);
		border: 1px solid
			color-mix(in srgb, var(--border) 60%, transparent);
		border-radius: 4px;
	}

	input::placeholder {
		color: var(--muted);
	}

	.search {
		font-family: var(--font-mono);
		font-size: 0.8125rem;
		color: var(--muted);
	}

	h2 {
		margin: 1.25rem 0 0.5rem;
		font-family: var(--font-mono);
		font-size: 0.75rem;
		font-weight: 500;
		color: var(--muted);
	}

	ul {
		margin: 0;
		padding: 0;
		list-style: none;
		border-inline-start: 1px solid
			color-mix(in srgb, var(--border) 40%, transparent);
	}

	li a {
		display: block;
		margin-inline-start: -1px;
		padding: 0.3rem 0 0.3rem 0.875rem;
		border-inline-start: 2px solid transparent;
		color: var(--text);
		text-decoration: none;
		line-height: 1.35;
	}

	li a:hover {
		color: var(--accent);
	}

	a[aria-current='page'] {
		color: var(--accent);
		border-inline-start-color: var(--accent);
	}

	.none {
		color: var(--muted);
	}
</style>
