<!-- The header and footer around every page. -->
<script lang="ts">
	import type { SiteTheme } from '#lib/themes.ts';
	import type { Snippet } from 'svelte';
	import SiteFooter from './site-footer.svelte';
	import SiteHeader from './site-header.svelte';

	type Props = {
		themes: readonly SiteTheme[];
		children: Snippet;
	};

	let { themes, children }: Props = $props();
</script>

<!-- The footer stays at the bottom of a page shorter than the screen. -->
<div class="frame">
	<SiteHeader {themes} />
	<div id="content" class="content">
		{@render children()}
	</div>
	<SiteFooter />
</div>

<style>
	.frame {
		display: flex;
		flex-direction: column;
		min-height: 100dvh;
	}

	.content {
		flex: 1;
	}
</style>
