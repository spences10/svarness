<script lang="ts">
	import { doc_path } from '#lib/docs/links.ts';
	import type { DocGroup } from '#lib/docs/types.ts';
	import { docs_copy } from '#lib/messaging.ts';

	type Props = {
		groups: readonly DocGroup[];
		current: string;
	};

	let { groups, current }: Props = $props();

	/** Keep the selected doc in view without scrolling the article. */
	function reveal(link: HTMLAnchorElement) {
		const menu = link.closest('aside');

		if (!menu) return;
		const item = link.getBoundingClientRect();
		const bounds = menu.getBoundingClientRect();

		if (item.top < bounds.top || item.bottom > bounds.bottom)
			menu.scrollTop += item.top - bounds.top - bounds.height / 2;
	}
</script>

<nav aria-label={docs_copy.nav_label}>
	{#each groups as group (group.title)}
		<h2>{group.title}</h2>
		<ul>
			{#each group.docs as doc (doc.slug)}
				<li>
					<a
						href={doc_path(doc.slug)}
						aria-current={current === doc.slug ? 'page' : undefined}
						{@attach current === doc.slug ? reveal : undefined}
					>
						{doc.title}
					</a>
				</li>
			{/each}
		</ul>
	{/each}
</nav>

<style>
	h2 {
		margin-bottom: 0.5rem;
		font-family: var(--font-mono);
		font-size: 0.8125rem;
		font-weight: 600;
		color: var(--heading);
	}

	ul {
		padding: 0;
		list-style: none;
		border-inline-start: var(--rule);
	}

	ul + h2 {
		margin-top: 1.5rem;
	}

	a {
		display: block;
		margin-inline-start: -1px;
		padding: 0.375rem 0.75rem;
		border-inline-start: 2px solid transparent;
		font-size: 0.875rem;
		line-height: 1.4;
		color: var(--text);
		text-decoration: none;
	}

	a:hover,
	a[aria-current] {
		color: var(--accent);
		background: color-mix(in srgb, var(--accent) 7%, transparent);
	}

	a[aria-current] {
		font-weight: 600;
		border-inline-start-color: var(--accent);
	}

	@media (max-width: 52rem) {
		a {
			padding-block: 0.75rem;
			font-size: 1rem;
		}
	}
</style>
