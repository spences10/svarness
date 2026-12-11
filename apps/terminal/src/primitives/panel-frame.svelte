<script lang="ts">
	import type { Theme } from '@svarness/view';
	import type { Snippet } from 'svelte';

	// The frame of a panel over the app: a rounded line with the title in
	// it, filled with the theme's surface colour. The app gives its panels
	// panel_theme, whose surface is the app's own background.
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
	backgroundColor={theme.surface}
	paddingX={2}
	paddingY={1}
	{width}
	flexShrink={0}>{@render children()}</box
>
