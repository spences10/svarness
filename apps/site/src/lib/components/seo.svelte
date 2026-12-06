<!-- A page's title, description, canonical address and share card. -->
<script lang="ts">
	import { brand } from '#lib/brand.ts';
	import { product } from '#lib/messaging.ts';
	import { absolute_url, site } from '#lib/site.ts';

	type Props = {
		/** The page's own title; the product name is added after it. */
		title?: string;
		description: string;
		/** The page's path, such as `/docs/queue`. */
		path: string;
		/** The same page as markdown, such as `/docs/queue.md`. */
		markdown?: string;
	};

	let { title, description, path, markdown }: Props = $props();

	const full_title = $derived(
		title
			? `${title} | ${product.name}`
			: `${product.name}: ${product.tagline}`,
	);

	const url = $derived(absolute_url(path));

	const image = $derived(
		new URL(brand.social_preview, site.url).href,
	);
</script>

<svelte:head>
	<title>{full_title}</title>
	<meta name="description" content={description} />
	<link rel="canonical" href={url} />
	<meta property="og:type" content="website" />
	<meta property="og:site_name" content={product.name} />
	<meta property="og:title" content={full_title} />
	<meta property="og:description" content={description} />
	<meta property="og:url" content={url} />
	<meta
		property="og:locale"
		content={site.language.replace('-', '_')}
	/>
	<meta property="og:image" content={image} />
	<meta property="og:image:type" content="image/png" />
	<meta
		property="og:image:width"
		content={String(brand.social_size.width)}
	/>
	<meta
		property="og:image:height"
		content={String(brand.social_size.height)}
	/>
	<meta property="og:image:alt" content={product.tagline} />
	<meta name="twitter:card" content="summary_large_image" />
	{#if markdown}
		<link
			rel="alternate"
			type="text/markdown"
			href={absolute_url(markdown)}
		/>
	{/if}
</svelte:head>
