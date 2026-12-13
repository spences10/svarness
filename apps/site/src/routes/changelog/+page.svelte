<script lang="ts">
	import Seo from '#lib/components/seo.svelte';
	import { chrome_copy, product } from '#lib/messaging.ts';
	import { site } from '#lib/site.ts';
	import type { PageServerData } from './$types';

	let { data }: { data: PageServerData } = $props();

	const date_format = new Intl.DateTimeFormat(site.language, {
		dateStyle: 'medium',
		timeZone: 'UTC',
	});
</script>

<Seo
	title={chrome_copy.changelog}
	description={`New features, fixes and breaking changes in each ${product.name} release, newest first.`}
	path="/changelog"
/>

<main>
	<header>
		<h1>{chrome_copy.changelog}</h1>
		<a href={`${site.repository}/releases`}>GitHub releases</a>
	</header>
	<nav aria-label="Jump to version">
		{#each data.releases as release (release.version)}
			<a href={`#v${release.version}`}>{release.version}</a>
		{/each}
	</nav>

	{#each data.releases as release, i (release.version)}
		<article id={`v${release.version}`}>
			<div class="version">
				<h2>
					<a href={`#v${release.version}`}>v{release.version}</a>
					{#if i === 0}<span>Latest</span>{/if}
				</h2>
				{#if release.date}
					<time datetime={release.date}>
						{date_format.format(new Date(release.date))}
					</time>
				{/if}
				<a
					href={`${site.npm}/v/${release.version}`}
					aria-label={`${chrome_copy.npm} ${release.version}`}
				>
					{chrome_copy.npm}
				</a>
			</div>
			<div class="prose">
				<!-- The server checks the rendered tags before publishing. -->
				{@html release.html}
			</div>
		</article>
	{/each}
</main>

<style>
	main {
		max-width: 64rem;
		margin-inline: auto;
		padding: clamp(2rem, 6vw, 5rem) var(--gutter);
		font: 0.875rem/1.5 var(--font-mono);
	}

	header,
	h2 {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 0.5rem 1rem;
	}

	header {
		justify-content: space-between;
	}

	h1 {
		color: var(--heading);
		font-size: clamp(2rem, 5vw, 3rem);
		letter-spacing: -0.04em;
	}

	nav {
		display: flex;
		gap: 0.5rem;
		overflow-x: auto;
		padding: 1rem 0.25rem;
		margin-inline: -0.25rem;
	}

	nav a,
	h2 span {
		padding: 0.25rem 0.6rem;
		border-radius: 0.4rem;
		background: var(--surface);
		font-size: 0.8125rem;
	}

	nav a,
	h2 a {
		color: var(--heading);
		text-decoration: none;
	}

	nav a:hover,
	h2 a:hover,
	article:target h2 a,
	h2 span {
		color: var(--accent);
	}

	article {
		display: grid;
		grid-template-columns: 13rem minmax(0, 1fr);
		gap: 1.5rem;
		padding-block: 2.5rem;
		border-top: 1px solid var(--hairline);
	}

	.version {
		position: sticky;
		top: calc(var(--header-height) + 1.5rem);
		align-self: start;
		color: var(--muted);
	}

	h2 {
		align-items: center;
		font-weight: 600;
		gap: 0.625rem;
	}

	time {
		display: block;
		margin-block: 0.5rem;
	}

	.prose {
		font-family: var(--font-text);
		overflow-wrap: anywhere;
	}

	.prose :global(h3) {
		font-size: 1rem;
	}

	.prose :global(h3:first-child) {
		margin-top: 0.4rem;
	}

	.prose :global(li + li) {
		margin-top: 0.75rem;
	}

	.prose :global(a[href*='/commit/']) {
		color: var(--muted);
		font: 0.8125rem var(--font-mono);
		text-decoration: none;
	}

	.prose :global(a:hover) {
		color: var(--link);
		text-decoration: underline;
	}

	@media (max-width: 48rem) {
		article {
			grid-template-columns: minmax(0, 1fr);
			gap: 1rem;
			padding-block: 1.5rem;
		}

		.version {
			position: static;
			display: flex;
			flex-wrap: wrap;
			align-items: center;
			gap: 0.5rem 1rem;
		}
	}
</style>
