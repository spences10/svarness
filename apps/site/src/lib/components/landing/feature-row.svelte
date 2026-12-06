<!-- One feature: what it does and the doc about it, then its reel. -->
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
		<div>
			<p>{feature.body}</p>
			<a href={doc_path(doc.slug)}>
				{landing_copy.read_more}
				{doc.title.toLowerCase()}
			</a>
		</div>
	</div>
	<div class="media">
		{@render children()}
	</div>
</section>

<style>
	.row {
		padding-block: clamp(2.5rem, 6vw, 5rem);
		border-top: 1px solid
			color-mix(in srgb, var(--border) 35%, transparent);
	}

	.text {
		display: grid;
		grid-template-columns: minmax(0, 5fr) minmax(0, 6fr);
		gap: 0.75rem clamp(1.5rem, 5vw, 4rem);
	}

	h3 {
		font-family: var(--font-mono);
		font-size: clamp(1.375rem, 2.4vw, 2rem);
		font-weight: 500;
		line-height: 1.2;
		letter-spacing: -0.03em;
		color: var(--heading);
		text-wrap: balance;
	}

	p {
		max-width: 52ch;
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

	.media {
		margin-top: clamp(1.5rem, 3vw, 2.5rem);
	}

	@media (max-width: 52rem) {
		.text {
			grid-template-columns: minmax(0, 1fr);
		}
	}
</style>
