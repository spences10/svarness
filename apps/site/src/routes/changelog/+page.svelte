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

<main
	class="mx-auto max-w-page px-gutter py-[clamp(2rem,6vw,5rem)] font-mono text-sm/[1.5]"
>
	<header
		class="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2"
	>
		<h1
			class="text-[clamp(2rem,5vw,3rem)] font-bold tracking-[-0.04em] text-heading"
		>
			{chrome_copy.changelog}
		</h1>
		<a href={`${site.repository}/releases`}>GitHub releases</a>
	</header>
	<nav
		class="-mx-1 flex gap-2 overflow-x-auto px-1 py-4"
		aria-label="Jump to version"
	>
		{#each data.releases as release (release.version)}
			<a
				class="rounded-[0.4rem] bg-card px-[0.6rem] py-1 text-[0.8125rem] text-heading no-underline hover:text-primary"
				href={`#v${release.version}`}
			>
				{release.version}
			</a>
		{/each}
	</nav>

	{#each data.releases as release, i (release.version)}
		<article
			class="group grid grid-cols-1 gap-4 border-t border-border py-6 md:grid-cols-[13rem_minmax(0,1fr)] md:gap-6 md:py-10"
			id={`v${release.version}`}
		>
			<div
				class="flex flex-wrap items-center gap-x-4 gap-y-2 self-start text-muted-foreground md:sticky md:top-[calc(var(--header-height)+1.5rem)] md:block"
			>
				<h2
					class="flex flex-wrap items-center gap-2.5 text-[1.5em] font-semibold"
				>
					<a
						class="text-heading no-underline group-target:text-primary hover:text-primary"
						href={`#v${release.version}`}>v{release.version}</a
					>
					{#if i === 0}
						<span
							class="rounded-[0.4rem] bg-card px-[0.6rem] py-1 text-[0.8125rem] text-primary"
							>Latest</span
						>
					{/if}
				</h2>
				{#if release.date}
					<time class="my-2 block" datetime={release.date}>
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
			<div
				class="prose font-sans [&_h3]:text-base [&_h3:first-child]:mt-[0.4rem] [&_li+li]:mt-3 commit:font-mono commit:text-[0.8125rem] commit:text-muted-foreground commit:no-underline commit:hover:text-link commit:hover:underline"
			>
				<!-- The server checks the rendered tags before publishing. -->
				{@html release.html}
			</div>
		</article>
	{/each}
</main>
