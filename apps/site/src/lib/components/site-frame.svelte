<script lang="ts">
	import type { SiteTheme } from '#lib/themes.ts';
	import type { Snippet } from 'svelte';
	import SiteFooter from './site-footer.svelte';
	import SiteHeader from './site-header.svelte';

	let {
		themes,
		children,
	}: { themes: readonly SiteTheme[]; children: Snippet } = $props();
</script>

<div class="flex min-h-dvh flex-col">
	<SiteHeader {themes} />
	<div id="content" class="flex-1">
		{@render children()}
	</div>
	<SiteFooter />
</div>
