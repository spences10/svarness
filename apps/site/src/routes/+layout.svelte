<script lang="ts">
	import { brand } from '#lib/brand.ts';
	import SiteFrame from '#lib/components/site-frame.svelte';
	import { chrome_copy } from '#lib/messaging.ts';
	import '@fontsource-variable/instrument-sans';
	import '@fontsource-variable/martian-mono/standard.css';
	import type { LayoutProps } from './$types';
	import './layout.css';

	let { data, children }: LayoutProps = $props();
</script>

<svelte:head>
	<link rel="icon" href={brand.favicon} type="image/svg+xml" />
	<link rel="apple-touch-icon" href={brand.apple_touch_icon} />
	<!-- The app's themes: one rule per <html data-theme>. -->
	{@html `<style>${data.theme_css}</style>`}
</svelte:head>

<a class="skip visually-hidden" href="#content">{chrome_copy.skip}</a>
<SiteFrame themes={data.themes}>
	{@render children()}
</SiteFrame>
