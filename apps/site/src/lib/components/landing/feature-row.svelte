<!-- One feature: what it does, the doc about it, and a mock of it. -->
<script lang="ts">
	import { doc_path } from '#lib/docs/links.ts';
	import type { DocLink } from '#lib/docs/types.ts';
	import { landing_copy, type Feature } from '#lib/messaging.ts';
	import type { Snippet } from 'svelte';

	type Props = {
		feature: Feature;
		/** The doc the feature links to, for its title. */
		doc: DocLink;
		children: Snippet;
	};

	let { feature, doc, children }: Props = $props();
</script>

<section
	class="row"
	id={feature.id}
	aria-labelledby={`${feature.id}-title`}
>
	<div class="text">
		<h3 id={`${feature.id}-title`}>{feature.title}</h3>
		<p>{feature.body}</p>
		<a href={doc_path(doc.slug)}>
			{landing_copy.read_more}
			{doc.title.toLowerCase()}
		</a>
	</div>
	<div class="mock" aria-hidden="true">
		{@render children()}
	</div>
</section>

<style>
	.row {
		display: grid;
		grid-template-columns: minmax(0, 5fr) minmax(0, 7fr);
		gap: clamp(1.5rem, 5vw, 4.5rem);
		align-items: center;
		padding-block: clamp(2.5rem, 6vw, 4.5rem);
		border-top: 1px solid
			color-mix(in srgb, var(--border) 35%, transparent);
	}

	h3 {
		font-family: var(--font-mono);
		font-size: 1.375rem;
		font-weight: 500;
		line-height: 1.25;
		letter-spacing: -0.02em;
		color: var(--heading);
	}

	p {
		margin-top: 0.875rem;
		max-width: 38ch;
		font-size: 1.0625rem;
		line-height: 1.65;
		color: var(--text);
	}

	a {
		display: inline-block;
		margin-top: 1rem;
		font-family: var(--font-mono);
		font-size: 0.8125rem;
	}

	@media (max-width: 52rem) {
		.row {
			grid-template-columns: minmax(0, 1fr);
		}
	}
</style>
