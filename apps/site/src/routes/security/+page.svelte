<script lang="ts">
	import DocOutline from '#lib/components/docs/outline.svelte';
	import Icon from '#lib/components/icon.svelte';
	import Seo from '#lib/components/seo.svelte';
	import Button from '#lib/components/ui/button/button.svelte';
	import { docs_copy } from '#lib/messaging.ts';
	import { security_card } from '#lib/og/cards.ts';
	import { resolve } from '$app/paths';
	import Review from '$repo/security/README.md';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	let outline_open = $state(false);
</script>

<Seo
	title={security_card.title}
	description={security_card.description}
	path="/security"
	card={security_card}
/>

<main
	class="mx-auto grid max-w-page justify-center gap-x-12 gap-y-6 px-gutter py-[clamp(2.5rem,6vw,5rem)] min-[72rem]:grid-cols-[minmax(0,auto)_16rem]"
>
	<aside
		class="self-start min-[72rem]:sticky min-[72rem]:top-[calc(var(--header-height)+1.5rem)] min-[72rem]:col-start-2 min-[72rem]:row-start-1 min-[72rem]:max-h-[calc(100dvh-var(--header-height)-3rem)] min-[72rem]:overflow-y-auto min-[72rem]:p-1"
	>
		<div class="flex flex-wrap items-center justify-between gap-2">
			<Button
				variant="ghost"
				size="sm"
				class="group px-0 min-[72rem]:hidden"
				aria-expanded={outline_open}
				aria-controls="security-outline"
				onclick={() => (outline_open = !outline_open)}
			>
				{docs_copy.on_this_page}
				<span class="text-link group-aria-expanded:rotate-180">
					<Icon name="disclose" size={16} />
				</span>
			</Button>
			<Button
				href={resolve('/security/inventory')}
				variant="outline"
				size="sm"
			>
				Release inventories <Icon name="arrow-right" size={16} />
			</Button>
		</div>
		<div
			id="security-outline"
			class={['mt-4', !outline_open && 'max-[72rem]:hidden']}
		>
			<DocOutline headings={data.headings} />
		</div>
	</aside>
	<article
		class="prose min-w-0 max-sm:[&_h1]:text-[clamp(1.65rem,8vw,2rem)] [&_h1+p]:text-xl [&_h1+p]:leading-relaxed [&_h2]:border-t [&_h2]:pt-6"
	>
		<Review />
	</article>
</main>
