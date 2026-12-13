<!-- "On this page": the doc's headings, marking the one being read. -->
<script lang="ts">
	import type { DocHeading } from '#lib/docs/types.ts';
	import { docs_copy } from '#lib/messaging.ts';

	let { headings }: { headings: readonly DocHeading[] } = $props();

	let active = $state('');

	/** Marks the heading nearest the top of the screen. */
	function follow_headings() {
		const observer = new IntersectionObserver(
			(entries) => {
				const top = entries
					.filter((entry) => entry.isIntersecting)
					.sort(
						(a, b) =>
							a.boundingClientRect.top - b.boundingClientRect.top,
					)
					.at(0);

				if (top) active = top.target.id;
			},
			{ rootMargin: '-64px 0px -70% 0px' },
		);

		for (const { id } of headings) {
			const element = document.getElementById(id);

			if (element) observer.observe(element);
		}

		return () => observer.disconnect();
	}
</script>

<nav aria-labelledby="on-this-page" {@attach follow_headings}>
	<h2 id="on-this-page">{docs_copy.on_this_page}</h2>
	<ul>
		{#each headings as heading (heading.id)}
			<li class={{ nested: heading.depth > 2 }}>
				<a
					href={`#${heading.id}`}
					aria-current={active === heading.id
						? 'location'
						: undefined}
				>
					{heading.text}
				</a>
			</li>
		{/each}
	</ul>
</nav>

<style>
	nav {
		font-size: 0.8125rem;
	}

	h2 {
		margin: 0 0 0.75rem;
		font-family: var(--font-mono);
		font-size: 0.75rem;
		font-weight: 500;
		color: var(--muted);
	}

	ul {
		margin: 0;
		padding: 0;
		list-style: none;
		border-inline-start: var(--rule);
	}

	.nested {
		padding-inline-start: 0.75rem;
	}

	a {
		display: block;
		margin-inline-start: -1px;
		padding: 0.25rem 0 0.25rem 0.75rem;
		border-inline-start: 2px solid transparent;
		color: var(--muted);
		text-decoration: none;
	}

	a:hover {
		color: var(--text);
	}

	a[aria-current='location'] {
		color: var(--text);
		border-inline-start-color: var(--accent);
	}

	@media (max-width: 72rem) {
		h2 {
			display: none;
		}

		a {
			padding-block: 0.625rem;
			font-size: 0.9375rem;
			color: var(--text);
		}
	}
</style>
