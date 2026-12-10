<script lang="ts">
	import FeatureRow from '#lib/components/landing/feature-row.svelte';
	import PackageManagerPicker from '#lib/components/landing/package-manager-picker.svelte';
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
	import {
		software_data,
		website_data,
	} from '#lib/structured-data.ts';
	import { brand } from '#lib/brand.ts';
	import { resolve } from '$app/paths';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const copy = landing_copy;
</script>

<Seo
	description={product.description}
	path="/"
	data={[website_data, software_data]}
/>

{#snippet mock(id: string)}
	{#if id === 'components'}
		<ComponentsMock progress={data.progress} />
	{:else if id === 'web'}
		<WebMock />
	{:else if id === 'models'}
		<ModelsMock />
	{:else if id === 'guardrails'}
		<GuardrailsMock />
	{:else if id === 'queue'}
		<QueueMock />
	{:else if id === 'widgets'}
		<WidgetsMock />
	{:else if id === 'thinking'}
		<ThinkingMock />
	{/if}
{/snippet}

<main>
	<!-- The README hero's lockup, then the showreel on the first screen. -->
	<section class="hero">
		<div class="pitch">
			<h1 class="lockup">
				<img src={brand.icon} alt="" width="96" height="96" />
				<span><span class="sv">sv</span>arness</span>
			</h1>
			<p class="summary">{product.summary}</p>
		</div>
		<div class="start">
			<div class="install">
				<p class="label">{copy.install_label}</p>
				<PackageManagerPicker />
				<InstallLine />
			</div>
			<div class="demo">
				<p>{copy.demo_note}</p>
				<InstallLine args="--demo" size="small" />
			</div>
			<p class="links">
				<a href={resolve('/docs')}>{copy.read_docs}</a>
				<a href={site.repository}>GitHub</a>
				<a href={site.npm}>npm</a>
			</p>
		</div>
	</section>

	<section class="showreel" aria-label={copy.reel_label}>
		<LiveReel name="showreel" label={copy.reel_label}>
			{#snippet fallback()}
				<Twin chart={data.chart} />
			{/snippet}
		</LiveReel>
		<p class="note">{copy.reel_note}</p>
	</section>

	<section class="intro" aria-labelledby="intro-title">
		<h2 id="intro-title">{product.tagline}</h2>
		<p class="lead">{copy.lead}</p>
	</section>

	<section class="features" aria-labelledby="features-title">
		<h2 id="features-title">{copy.features_title}</h2>
		{#each copy.features as feature, index (feature.id)}
			<FeatureRow {feature} doc={data.feature_docs[index]}>
				{#if feature.reel}
					<LiveReel name={feature.reel} label={feature.title}>
						{#snippet fallback()}
							{@render mock(feature.id)}
						{/snippet}
					</LiveReel>
				{:else}
					{@render mock(feature.id)}
				{/if}
			</FeatureRow>
		{/each}
	</section>

	<section class="closing" aria-labelledby="closing-title">
		<h2 id="closing-title">{copy.closing.title}</h2>
		<p>{copy.closing.body}</p>
		<InstallLine />
	</section>
</main>

<style>
	main {
		max-width: var(--page-width);
		margin-inline: auto;
		padding-inline: var(--gutter);
	}

	.hero {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		align-items: end;
		gap: 2rem clamp(2rem, 5vw, 4rem);
		padding-block: clamp(2.5rem, 6vw, 4.5rem) clamp(2rem, 4vw, 3rem);
	}

	@media (max-width: 52rem) {
		.hero {
			grid-template-columns: minmax(0, 1fr);
			align-items: start;
		}
	}

	.showreel {
		padding-bottom: clamp(3rem, 7vw, 6rem);
	}

	.note {
		margin-top: 0.75rem;
		font-family: var(--font-mono);
		font-size: 0.8125rem;
		color: var(--muted);
	}

	.lockup {
		display: flex;
		align-items: center;
		gap: clamp(1rem, 2.5vw, 1.75rem);
		font-family: var(--font-mono);
		font-size: clamp(3rem, 8vw, 5.5rem);
		font-weight: 800;
		line-height: 1;
		letter-spacing: -0.05em;
		color: var(--text);
	}

	.lockup img {
		width: 1.1em;
		height: 1.1em;
		flex-shrink: 0;
		/* The SVG draws its own tile: glow its shape, never clip it. */
		filter: drop-shadow(
			0 0 0.75rem color-mix(in srgb, var(--border) 55%, transparent)
		);
	}

	.sv {
		color: var(--accent);
		text-shadow: 0 0 0.25em
			color-mix(in srgb, var(--accent) 70%, transparent);
	}

	.summary {
		margin-top: 1.5rem;
		max-width: 32ch;
		font-size: clamp(1.25rem, 2.4vw, 1.75rem);
		line-height: 1.35;
		color: var(--text);
	}

	.intro {
		display: grid;
		grid-template-columns: minmax(0, 6fr) minmax(0, 5fr);
		gap: 1.5rem clamp(2rem, 5vw, 4rem);
		padding-block: clamp(3rem, 7vw, 5rem);
		border-top: 1px solid
			color-mix(in srgb, var(--border) 35%, transparent);
	}

	@media (max-width: 52rem) {
		.intro {
			grid-template-columns: minmax(0, 1fr);
		}
	}

	.intro h2 {
		max-width: 20ch;
		font-family: var(--font-mono);
		font-size: clamp(1.75rem, 3.4vw, 2.75rem);
		font-weight: 700;
		line-height: 1.1;
		letter-spacing: -0.04em;
		color: var(--text);
		text-wrap: balance;
	}

	.lead {
		max-width: 46ch;
		font-size: 1.125rem;
		line-height: 1.6;
		color: var(--muted);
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
		margin-top: 1.5rem;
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
</style>
