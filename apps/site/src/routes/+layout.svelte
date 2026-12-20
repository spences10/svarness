<script lang="ts">
	import { brand } from '#lib/brand.ts';
	import SiteFrame from '#lib/components/site/frame.svelte';
	import { chrome_copy } from '#lib/messaging.ts';
	import { swipe } from '#lib/swipe.ts';
	import { onNavigate } from '$app/navigation';
	import '@fontsource-variable/space-grotesk';
	import '@fontsource-variable/victor-mono';
	import '@fontsource-variable/victor-mono/wght-italic.css';
	import type { LayoutProps } from './$types';
	import './layout.css';

	let { data, children }: LayoutProps = $props();

	onNavigate((navigation) => {
		const { from, to, complete } = navigation;

		if (from?.url.pathname === to?.url.pathname) return;

		if (
			navigation.type === 'link' &&
			navigation.event.target instanceof Element &&
			navigation.event.target.closest('#docs a')
		) {
			return () => {
				document
					.querySelector('main article.prose')
					?.classList.add('sidebar-entry');
			};
		}

		return new Promise<void>((resume) => {
			swipe('page', () => {
				resume();

				return complete;
			});
		});
	});
</script>

<svelte:head>
	<link rel="icon" href={brand.favicon} type="image/svg+xml" />
	<link rel="apple-touch-icon" href={brand.apple_touch_icon} />
	<link rel="stylesheet" href="/themes.css" />
</svelte:head>

<a
	class="sr-only focus:not-sr-only focus:absolute focus:inset-s-2 focus:top-2 focus:z-30 focus:border focus:border-primary focus:bg-card focus:px-3 focus:py-2 focus:text-foreground"
	href="#content"
>
	{chrome_copy.skip}
</a>
<SiteFrame themes={data.themes}>
	{@render children()}
</SiteFrame>
