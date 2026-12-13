<script lang="ts">
	import SearchField from '#lib/components/docs/search-field.svelte';
	import Icon from '#lib/components/icon.svelte';
	import Seo from '#lib/components/seo.svelte';
	import * as Accordion from '#lib/components/ui/accordion/index.ts';
	import { doc_path } from '#lib/docs/links.ts';
	import { docs_copy } from '#lib/messaging.ts';
	import { docs_card } from '#lib/og/cards.ts';
	import { docs_data } from '#lib/structured-data.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const [intro, ...topics] = $derived(data.groups);
</script>

<Seo
	card={docs_card}
	data={docs_data}
	title={docs_copy.title}
	description={docs_copy.description}
	path="/docs"
/>

<div
	class="mt-3 mb-8 grid grid-cols-1 items-center gap-[clamp(1rem,3vw,2.5rem)] sm:grid-cols-2"
>
	<div>
		<h1
			class="text-[clamp(2.5rem,5vw,3.5rem)] font-bold leading-none tracking-[-0.045em] text-heading"
		>
			{docs_copy.title}
		</h1>
		<p
			class="mt-3.5 max-w-[46ch] text-[1.125rem] text-secondary-foreground"
		>
			{docs_copy.description}
		</p>
	</div>
	<SearchField />
</div>

{#if intro}
	<nav
		class="grid grid-cols-1 gap-[clamp(1rem,3vw,2.5rem)] sm:grid-cols-2"
		aria-label={intro.title}
	>
		{#each intro.docs as doc (doc.slug)}
			<a
				class="rounded-lg border border-border bg-card p-[clamp(1.125rem,2.5vw,1.75rem)] text-secondary-foreground no-underline hover:border-primary"
				href={doc_path(doc.slug)}
			>
				<strong
					class="mb-2 flex items-center gap-3 text-[1.375rem] leading-[1.3] text-heading"
				>
					<span class="flex text-link">
						<Icon
							size={25}
							name={doc.slug === 'examples' ? 'code' : 'terminal'}
						/>
					</span>
					{doc.title}
				</strong>
				{doc.description}
			</a>
		{/each}
	</nav>
{/if}

<nav
	class="mt-[clamp(2rem,4vw,3rem)] grid grid-cols-1 gap-[clamp(1rem,3vw,2.5rem)] sm:grid-cols-2 min-[56rem]:grid-cols-3"
	aria-label={docs_copy.nav_label}
>
	{#each topics as group (group.title)}
		<section class="border-t border-border pt-5">
			<h2 class="font-mono text-base font-semibold text-heading">
				{group.title}
			</h2>
			<ul class="mt-2">
				{#each group.docs as doc (doc.slug)}
					<li>
						<a
							class="block py-2.5 text-foreground no-underline hover:text-link hover:underline sm:py-1.5"
							href={doc_path(doc.slug)}
						>
							{doc.title}
						</a>
					</li>
				{/each}
			</ul>
		</section>
	{/each}
</nav>

<section
	class="mt-12 grid gap-5 border-t pt-8 md:grid-cols-[1fr_2fr]"
	aria-labelledby="questions"
>
	<h2 id="questions" class="text-2xl font-semibold">
		Common questions
	</h2>
	<Accordion.Root type="multiple">
		{#each docs_copy.questions as [question, answer, title, slug] (question)}
			<Accordion.Item value={question}>
				<Accordion.Trigger>{question}</Accordion.Trigger>
				<Accordion.Content>
					<p>{answer} <a href={doc_path(slug)}>{title}</a></p>
				</Accordion.Content>
			</Accordion.Item>
		{/each}
	</Accordion.Root>
</section>
