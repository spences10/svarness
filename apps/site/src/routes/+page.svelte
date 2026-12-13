<script lang="ts">
	import Icon from '#lib/components/icon.svelte';
	import Illustration from '#lib/components/landing/illustration.svelte';
	import QuickStart from '#lib/components/landing/quick-start.svelte';
	import LiveReel from '#lib/components/live-reel.svelte';
	import Seo from '#lib/components/seo.svelte';
	import { doc_path } from '#lib/docs/links.ts';
	import {
		landing_copy as copy,
		launch_command,
		product,
	} from '#lib/messaging.ts';
	import { package_manager } from '#lib/package-manager.svelte.ts';
	import {
		software_data,
		website_data,
	} from '#lib/structured-data.ts';
	import { resolve } from '$app/paths';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const start = doc_path('getting-started');
</script>

<Seo
	description={product.description}
	path="/"
	data={[website_data, software_data]}
/>

<main>
	<section class="hero" aria-labelledby="pitch">
		<div>
			<a class="version" href={resolve('/changelog')}
				><Icon name="tag" size={16} />svarness v{data.version}</a
			>
			<h1 id="pitch">
				{#each copy.headline as line (line)}<span
						>{line}
					</span>{/each}
			</h1>
			<p class="summary">{product.summary}</p>
			<div class="actions">
				<a class="primary" href={start}
					><Icon name="book" />{copy.start}</a
				>
				<a href={doc_path('examples')}
					><Icon name="code" />{copy.examples}</a
				>
			</div>
		</div>
		<QuickStart node={data.minimum_node} />
	</section>

	<LiveReel />

	<section class="band" aria-labelledby="why">
		<h2 id="why">Why svarness?</h2>
		<div class="columns">
			{#each copy.features as feature (feature.title)}
				<div>
					<Illustration subject={feature.subject} />
					<h3>{feature.title}</h3>
					<p>{feature.body}</p>
					<div class="links">
						{#each feature.links as [title, slug] (slug)}
							<a href={doc_path(slug)}>{title}</a>
						{/each}
					</div>
				</div>
			{/each}
		</div>
		<nav class="links tools" aria-label="Customise svarness">
			<strong>Make it yours</strong>
			{#each copy.tools as [title, slug] (slug)}
				<a href={doc_path(slug)}>{title}</a>
			{/each}
		</nav>
	</section>

	<section class="band split" aria-labelledby="first">
		<div>
			<h2 id="first">Your first session</h2>
			<p>
				Run <code>{launch_command(package_manager.current)}</code> in your
				project, then try these commands inside svarness.
			</p>
			<a class="guide" href={start}
				><Icon name="book" />Getting started guide</a
			>
		</div>
		<ol>
			{#each copy.steps as [command, title, body] (command)}
				<li>
					<code>{command}</code>
					<div>
						<h3>{title}</h3>
						<p>{body}</p>
					</div>
				</li>
			{/each}
		</ol>
	</section>

	<section class="band split" aria-labelledby="questions">
		<h2 id="questions">Common questions</h2>
		<div>
			{#each copy.questions as [question, answer, title, slug] (question)}
				<details>
					<summary
						>{question}<Icon name="disclose" size={20} /></summary
					>
					<p>{answer} <a href={doc_path(slug)}>{title}</a></p>
				</details>
			{/each}
		</div>
	</section>
</main>

<style>
	main {
		max-width: var(--page-width);
		margin-inline: auto;
		padding-inline: var(--gutter);
		--space: clamp(2.5rem, 4.5vw, 4rem);
	}
	.hero {
		display: grid;
		align-items: center;
		grid-template-columns: 1.35fr minmax(24rem, 1fr);
		gap: 2rem var(--space);
		padding-block: var(--space);
	}
	.version,
	.links,
	.actions,
	.guide {
		font: 500 0.875rem/1.5 var(--font-mono);
	}
	.version,
	.guide,
	.actions a {
		display: inline-flex;
		align-items: center;
		gap: 0.625rem;
		text-decoration: none;
	}
	.version:hover,
	.guide:hover,
	.actions a:not(.primary):hover {
		text-decoration: underline;
	}
	h1 {
		font-size: clamp(2rem, 5.05vw, 4.5rem);
		line-height: 1.035;
		letter-spacing: -0.06em;
		margin-block: 1.125rem;
	}
	h1 span {
		display: block;
	}
	h1 span:last-child {
		color: var(--accent);
	}
	.summary {
		max-width: 49ch;
		font-size: clamp(1.0625rem, 1.55vw, 1.25rem);
		line-height: 1.5;
		color: var(--secondary);
	}
	.actions,
	.links {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 0.5rem 1rem;
	}
	.actions {
		margin-top: 1.5rem;
		gap: 1.5rem;
	}
	.actions a {
		min-height: 2.875rem;
	}
	.primary {
		padding-inline: 1.25rem;
		border-radius: var(--radius);
		background: var(--accent);
		color: var(--bg);
		font-weight: 700;
	}
	.primary:hover {
		background: var(--link);
	}
	.band {
		border-top: 1px solid var(--hairline);
		padding-block: var(--space);
	}
	h2 {
		font-size: clamp(1.875rem, 3.25vw, 2.625rem);
		letter-spacing: -0.045em;
		line-height: 1.1;
	}
	h3 {
		font-size: 1.375rem;
		letter-spacing: -0.025em;
		line-height: 1.35;
	}
	.band p {
		color: var(--secondary);
		font-size: 1.0625rem;
		margin-top: 0.5rem;
	}
	code {
		color: var(--code);
	}
	.columns {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: 2rem clamp(1.5rem, 4vw, 4rem);
		margin-block: 2rem;
	}
	.columns .links {
		margin-top: 1rem;
	}
	.tools {
		border-top: 1px dashed var(--hairline);
		padding-top: 1.75rem;
		gap: 0.75rem 1.75rem;
	}
	.split {
		display: grid;
		grid-template-columns: 1fr 1.65fr;
		gap: var(--space);
	}
	.guide {
		margin-top: 1.5rem;
	}
	ol {
		list-style: none;
		padding: 0;
	}
	li {
		display: grid;
		grid-template-columns: 7rem 1fr;
		align-items: baseline;
		position: relative;
	}
	li:not(:last-child) {
		padding-bottom: 2rem;
	}
	li:not(:last-child)::before {
		content: '';
		position: absolute;
		inset: 2.6rem auto 0.5rem 2.5rem;
		border-left: 1px dashed var(--border);
	}
	li code {
		justify-self: start;
		text-align: center;
		width: 5rem;
		padding: 0.375rem;
		background: var(--surface);
		border-radius: 0.5rem;
	}
	details {
		border-bottom: 1px solid var(--hairline);
	}
	summary {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 1rem;
		cursor: pointer;
		font-size: 1.1875rem;
		font-weight: 600;
		padding-block: 1rem;
	}
	summary::-webkit-details-marker {
		display: none;
	}
	summary :global(svg) {
		color: var(--link);
		transition: transform 160ms ease;
	}
	details[open] summary :global(svg) {
		transform: rotate(180deg);
	}
	summary:hover {
		color: var(--link);
	}
	details p {
		margin: 0 0 1.25rem;
		max-width: var(--measure);
	}
	@media (max-width: 56rem) {
		.hero,
		.columns,
		.split {
			grid-template-columns: minmax(0, 1fr);
		}
		.hero {
			max-width: 38rem;
			margin: auto;
		}
		h1 {
			font-size: clamp(2rem, 10vw, 4rem);
		}
		.columns p {
			max-width: var(--measure);
		}
	}
	@media (max-width: 30rem) {
		.hero {
			padding-block: 2rem 2.5rem;
		}
		.actions {
			gap: 1rem;
			font-size: 0.8125rem;
		}
		.primary {
			padding-inline: 0.875rem;
		}
		li {
			grid-template-columns: 5.75rem 1fr;
		}
		li h3 {
			font-size: 1.125rem;
		}
	}
</style>
