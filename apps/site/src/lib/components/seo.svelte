<!-- A page's title, description, canonical address and share card, through svead. -->
<script lang="ts">
	import { product } from '#lib/messaging.ts';
	import {
		card_height,
		card_path,
		card_width,
		site_card,
		type Card,
	} from '#lib/og/cards.ts';
	import { absolute_url, site } from '#lib/site.ts';
	import {
		Head,
		SchemaOrg,
		type SchemaOrgProps,
		type SeoConfig,
	} from 'svead';

	type Props = {
		/** The page's own title; the product name is added after it. */
		title?: string;
		description: string;
		/** The page's path, such as `/docs/queue`. */
		path: string;
		/** The same page as markdown, such as `/docs/queue.md`. */
		markdown?: string;
		/** The share card (src/lib/og/cards.ts); the site's by default. */
		card?: Card;
		/** What the page is, in schema.org terms (src/lib/structured-data.ts). */
		data?: SchemaOrgProps['schema'];
	};

	let {
		title,
		description,
		path,
		markdown,
		card = site_card,
		data,
	}: Props = $props();

	const seo_config: SeoConfig = $derived({
		title: title
			? `${title} | ${product.name}`
			: `${product.name}: ${product.tagline}`,
		description,
		url: absolute_url(path),
		website: new URL(site.url).hostname,
		site_name: product.name,
		language: site.language.replace('-', '_'),
		open_graph_image: absolute_url(card_path(card)),
		open_graph_image_alt: `${card.title} ${card.description}`,
		open_graph_image_type: 'image/png',
		open_graph_image_width: card_width,
		open_graph_image_height: card_height,
		twitter_card_type: 'summary_large_image',
	});
</script>

<Head {seo_config} />

{#if data}
	<SchemaOrg schema={data} />
{/if}

<svelte:head>
	<!-- Where an agent finds every doc as markdown. -->
	<link
		rel="alternate"
		type="text/plain"
		title="llms.txt"
		href={absolute_url('/llms.txt')}
	/>
	{#if markdown}
		<link
			rel="alternate"
			type="text/markdown"
			href={absolute_url(markdown)}
		/>
	{/if}
</svelte:head>
