<script lang="ts">
	import FeatureRow from '#lib/components/landing/feature-row.svelte';
	import InstallLine from '#lib/components/landing/install-line.svelte';
	import '#lib/components/landing/mock.css';
	import ComponentsMock from '#lib/components/landing/mocks/components.svelte';
	import GuardrailsMock from '#lib/components/landing/mocks/guardrails.svelte';
	import ModelsMock from '#lib/components/landing/mocks/models.svelte';
	import QueueMock from '#lib/components/landing/mocks/queue.svelte';
	import ThinkingMock from '#lib/components/landing/mocks/thinking.svelte';
	import WebMock from '#lib/components/landing/mocks/web.svelte';
	import WidgetsMock from '#lib/components/landing/mocks/widgets.svelte';
	import Twin from '#lib/components/landing/twin.svelte';
	import LiveReel from '#lib/components/live-reel.svelte';
	import Seo from '#lib/components/seo.svelte';
	import { landing_copy, product } from '#lib/messaging.ts';
	import { site } from '#lib/site.ts';
	import { resolve } from '$app/paths';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const copy = landing_copy;
</script>

<Seo description={product.description} path="/" />

<main>
	<section class="hero">
		<div class="pitch">
			<h1>{product.tagline}</h1>
			<p class="lead">{copy.lead}</p>
			<div class="install">
				<p class="label">{copy.install_label}</p>
				<InstallLine command={product.install} />
			</div>
			<div class="demo">
				<p>{copy.demo_note}</p>
				<InstallLine command={product.demo} size="small" />
			</div>
			<p class="links">
				<a href={resolve('/docs')}>{copy.read_docs}</a>
				<a href={site.repository}>GitHub</a>
				<a href={site.npm}>npm</a>
			</p>
		</div>
		<div class="visual">
			<Twin chart={data.chart} />
		</div>
	</section>

	<section class="features" aria-labelledby="features-title">
		<h2 id="features-title">{copy.features_title}</h2>
		{#each copy.features as feature, index (feature.id)}
			<FeatureRow {feature} doc={data.feature_docs[index]}>
				{#if feature.id === 'components'}
					<LiveReel name="components">
						{#snippet still()}
							<ComponentsMock progress={data.progress} />
						{/snippet}
					</LiveReel>
				{:else if feature.id === 'web'}
					<WebMock />
				{:else if feature.id === 'models'}
					<ModelsMock />
				{:else if feature.id === 'guardrails'}
					<GuardrailsMock />
				{:else if feature.id === 'queue'}
					<QueueMock />
				{:else if feature.id === 'widgets'}
					<WidgetsMock />
				{:else}
					<ThinkingMock />
				{/if}
			</FeatureRow>
		{/each}
	</section>

	<section class="closing" aria-labelledby="closing-title">
		<h2 id="closing-title">{copy.closing.title}</h2>
		<p>{copy.closing.body}</p>
		<InstallLine command={product.install} />
	</section>
</main>

<style>
	main {
		max-width: 84rem;
		margin-inline: auto;
		padding-inline: clamp(1rem, 4vw, 2.5rem);
	}

	.hero {
		display: grid;
		grid-template-columns: minmax(0, 5fr) minmax(0, 7fr);
		gap: clamp(2rem, 5vw, 4.5rem);
		align-items: center;
		padding-block: clamp(2.5rem, 7vw, 6rem);
	}

	h1 {
		max-width: 19ch;
		font-family: var(--font-mono);
		font-size: clamp(2rem, 3.4vw, 3rem);
		font-weight: 500;
		font-stretch: 87.5%;
		line-height: 1.08;
		letter-spacing: -0.04em;
		color: var(--text);
		text-wrap: balance;
	}

	.lead {
		margin-top: 1.5rem;
		max-width: 40ch;
		font-size: 1.125rem;
		line-height: 1.6;
		color: var(--muted);
	}

	.install {
		margin-top: 2rem;
	}

	.label,
	.demo p {
		margin-bottom: 0.5rem;
		font-family: var(--font-mono);
		font-size: 0.75rem;
		color: var(--muted);
	}

	.demo {
		margin-top: 1.25rem;
	}

	.links {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem 1.5rem;
		margin-top: 2rem;
		font-family: var(--font-mono);
		font-size: 0.875rem;
	}

	.links a {
		color: var(--muted);
	}

	.links a:first-child {
		color: var(--link);
	}

	.links a:hover {
		color: var(--text);
	}

	.features > h2,
	.closing h2 {
		font-family: var(--font-mono);
		font-size: 0.875rem;
		font-weight: 500;
		color: var(--muted);
		padding-bottom: 1rem;
	}

	.closing {
		display: grid;
		justify-items: start;
		gap: 1rem;
		padding-block: clamp(3rem, 7vw, 5rem);
		border-top: 1px solid
			color-mix(in srgb, var(--border) 35%, transparent);
	}

	.closing h2 {
		padding: 0;
		font-size: clamp(1.5rem, 3vw, 2.25rem);
		font-weight: 500;
		letter-spacing: -0.03em;
		color: var(--text);
	}

	.closing p {
		color: var(--muted);
	}

	@media (max-width: 60rem) {
		.hero {
			grid-template-columns: minmax(0, 1fr);
		}
	}
</style>
