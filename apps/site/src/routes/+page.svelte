<script lang="ts">
	import Icon from '#lib/components/icon.svelte';
	import Illustration from '#lib/components/landing/illustration.svelte';
	import QuickStart from '#lib/components/landing/quick-start.svelte';
	import LiveReel from '#lib/components/live-reel.svelte';
	import Seo from '#lib/components/seo.svelte';
	import * as Accordion from '#lib/components/ui/accordion/index.ts';
	import Button from '#lib/components/ui/button/button.svelte';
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

	const split =
		'grid grid-cols-[1fr_1.65fr] gap-(--space) border-t border-border py-(--space) max-[56rem]:grid-cols-1';
</script>

<Seo
	description={product.description}
	path="/"
	data={[website_data, software_data]}
/>

{#snippet heading(id: string, title: string)}
	<h2
		{id}
		class="text-[clamp(1.875rem,3.25vw,2.625rem)] leading-[1.1] font-bold tracking-[-0.045em]"
	>
		{title}
	</h2>
{/snippet}

<main
	class="mx-auto max-w-page px-gutter [--space:clamp(2.5rem,4.5vw,4rem)]"
>
	<section
		class="grid grid-cols-[1.35fr_minmax(24rem,1fr)] items-center gap-x-(--space) gap-y-8 py-(--space) max-[56rem]:mx-auto max-[56rem]:max-w-[38rem] max-[56rem]:grid-cols-1 max-[30rem]:pt-8 max-[30rem]:pb-10"
		aria-labelledby="pitch"
	>
		<div>
			<a
				class="inline-flex items-center gap-2.5 font-mono text-sm leading-normal font-medium no-underline hover:underline"
				href={resolve('/changelog')}
				><Icon name="tag" size={16} />svarness v{data.version}</a
			>
			<h1
				id="pitch"
				class="my-4.5 text-[clamp(2rem,5.05vw,4.5rem)] leading-[1.035] font-bold tracking-[-0.06em] max-[56rem]:text-[clamp(2rem,10vw,4rem)]"
			>
				{#each copy.headline as line (line)}
					<span class="block last:text-primary">{line} </span>
				{/each}
			</h1>
			<p
				class="max-w-[49ch] text-[clamp(1.0625rem,1.55vw,1.25rem)] leading-normal text-secondary-foreground"
			>
				{product.summary}
			</p>
			<div
				class="mt-6 flex flex-wrap items-center gap-6 max-[30rem]:gap-4"
			>
				<Button
					href={start}
					class="max-[30rem]:px-3.5 max-[30rem]:text-[0.8125rem]"
				>
					<Icon name="book" />{copy.start}
				</Button>
				<Button
					variant="link"
					href={doc_path('examples')}
					class="max-[30rem]:text-[0.8125rem]"
				>
					<Icon name="code" />{copy.examples}
				</Button>
			</div>
		</div>
		<QuickStart node={data.minimum_node} />
	</section>

	<LiveReel />

	<section
		class="border-t border-border py-(--space)"
		aria-labelledby="why"
	>
		{@render heading('why', 'Why svarness?')}
		<div
			class="my-8 grid grid-cols-3 gap-x-[clamp(1.5rem,4vw,4rem)] gap-y-8 max-[56rem]:grid-cols-1"
		>
			{#each copy.features as feature (feature.title)}
				<div>
					<Illustration subject={feature.subject} />
					<h3
						class="text-[1.375rem] leading-[1.35] font-bold tracking-tight"
					>
						{feature.title}
					</h3>
					<p
						class="mt-2 text-[1.0625rem] text-secondary-foreground max-[56rem]:max-w-measure"
					>
						{feature.body}
					</p>
					<div
						class="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 font-mono text-sm leading-normal font-medium"
					>
						{#each feature.links as [title, slug] (slug)}
							<a href={doc_path(slug)}>{title}</a>
						{/each}
					</div>
				</div>
			{/each}
		</div>
		<nav
			class="flex flex-wrap items-center gap-x-7 gap-y-3 border-t border-dashed border-border pt-7 font-mono text-sm leading-normal font-medium"
			aria-label="Customise svarness"
		>
			<strong>Make it yours</strong>
			{#each copy.tools as [title, slug] (slug)}
				<a href={doc_path(slug)}>{title}</a>
			{/each}
		</nav>
	</section>

	<section class={split} aria-labelledby="first">
		<div>
			{@render heading('first', 'Your first session')}
			<p class="mt-2 text-[1.0625rem] text-secondary-foreground">
				Run <code class="text-code"
					>{launch_command(package_manager.current)}</code
				> in your project, then try these commands inside svarness.
			</p>
			<Button variant="link" class="mt-6 h-auto" href={start}>
				<Icon name="book" />Getting started guide
			</Button>
		</div>
		<ol>
			{#each copy.steps as [command, title, body] (command)}
				<li
					class="relative grid grid-cols-[7rem_1fr] items-baseline not-last:pb-8 before:absolute before:top-[2.6rem] before:bottom-2 before:left-10 before:border-l before:border-dashed before:border-input last:before:hidden max-[30rem]:grid-cols-[5.75rem_1fr]"
				>
					<code
						class="w-20 justify-self-start rounded-[0.5rem] bg-card p-1.5 text-center text-code"
						>{command}</code
					>
					<div>
						<h3
							class="text-[1.375rem] leading-[1.35] font-bold tracking-tight max-[30rem]:text-[1.125rem]"
						>
							{title}
						</h3>
						<p
							class="mt-2 text-[1.0625rem] text-secondary-foreground"
						>
							{body}
						</p>
					</div>
				</li>
			{/each}
		</ol>
	</section>

	<section class={split} aria-labelledby="questions">
		{@render heading('questions', 'Common questions')}
		<Accordion.Root type="multiple">
			{#each copy.questions as [question, answer, title, slug] (question)}
				<Accordion.Item value={question}>
					<Accordion.Trigger>{question}</Accordion.Trigger>
					<Accordion.Content>
						<p class="max-w-measure">
							{answer} <a href={doc_path(slug)}>{title}</a>
						</p>
					</Accordion.Content>
				</Accordion.Item>
			{/each}
		</Accordion.Root>
	</section>
</main>
