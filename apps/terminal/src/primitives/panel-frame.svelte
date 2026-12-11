<script lang="ts">
	import type { Theme } from '@svarness/view';
	import type { Snippet } from 'svelte';

	// The frame of a panel over the app: a rounded line with the title in
	// it, and the surface colour inside the line. A terminal colours whole
	// cells, so a fill under the line's own cells shows as square corners
	// outside the rounded ones; here those cells keep what is behind them.
	let {
		title,
		theme,
		width,
		children,
	}: {
		title: string;
		theme: Theme;
		width: number;
		children: Snippet;
	} = $props();
</script>

<box
	{title}
	titleColor={theme.accent}
	border
	borderStyle="rounded"
	borderColor={theme.accent}
	{width}
	flexShrink={0}
>
	<box backgroundColor={theme.surface} paddingX={2} paddingY={1}
		>{@render children()}</box
	>
</box>
