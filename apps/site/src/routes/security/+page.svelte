<script lang="ts">
	import DocOutline from '#lib/components/docs/outline.svelte';
	import Seo from '#lib/components/seo.svelte';
	import { security_card } from '#lib/og/cards.ts';
	import Review from '$repo/security/README.md';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<Seo
	title={security_card.title}
	description={security_card.description}
	path="/security"
	card={security_card}
/>

<main
	class="mx-auto grid max-w-page justify-center gap-12 px-gutter py-[clamp(2.5rem,6vw,5rem)] min-[72rem]:grid-cols-[minmax(0,auto)_16rem]"
>
	<article
		class="prose min-w-0 max-sm:[&_h1]:text-[clamp(1.65rem,8vw,2rem)] [&_h1+p]:text-xl [&_h1+p]:leading-relaxed [&_h2]:border-t [&_h2]:pt-6"
	>
		<Review />
	</article>
	<aside
		class="sticky top-[calc(var(--header-height)+1.5rem)] max-h-[calc(100dvh-var(--header-height)-3rem)] self-start overflow-y-auto p-1 max-[72rem]:hidden"
	>
		<DocOutline headings={data.headings} />
	</aside>
</main>
