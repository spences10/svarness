<script lang="ts">
	import { brand } from '#lib/brand.ts';
	import SiteFrame from '#lib/components/site-frame.svelte';
	import { chrome_copy } from '#lib/messaging.ts';
	import { onNavigate } from '$app/navigation';
	import { prefersReducedMotion } from 'svelte/motion';
	import '@fontsource-variable/space-grotesk';
	import '@fontsource-variable/victor-mono';
	import '@fontsource-variable/victor-mono/wght-italic.css';
	import type { LayoutProps } from './$types';
	import './layout.css';

	let { data, children }: LayoutProps = $props();

	onNavigate(({ from, to, complete }) => {
		if (
			!document.startViewTransition ||
			prefersReducedMotion.current ||
			from?.url.pathname === to?.url.pathname
		)
			return;

		// Let SvelteKit swap pages between the browser's two snapshots.
		return new Promise<void>((resume) => {
			const transition = document.startViewTransition(async () => {
				resume();
				await complete;
			});

			// A second navigation can skip an in-flight animation.
			transition.ready.catch(() => {});
		});
	});
</script>

<svelte:head>
	<link rel="icon" href={brand.favicon} type="image/svg+xml" />
	<link rel="apple-touch-icon" href={brand.apple_touch_icon} />
	<link rel="stylesheet" href="/themes.css" />
</svelte:head>

<a
	class="sr-only focus:not-sr-only focus:absolute focus:start-2 focus:top-2 focus:z-30 focus:border focus:border-primary focus:bg-card focus:px-3 focus:py-2 focus:text-foreground"
	href="#content">{chrome_copy.skip}</a
>
<SiteFrame themes={data.themes}>
	{@render children()}
</SiteFrame>
