<script lang="ts">
	import type { Theme } from '@svarness/view';
	import type { Snippet } from 'svelte';

	// The frame of a panel over the app: a rounded line with the title in
	// it, filled with the app's own background so the line is all that
	// marks it. A terminal colours whole cells, so a fill of another colour
	// shows as square corners outside the rounded ones.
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
	backgroundColor={theme.background}
	paddingX={2}
	paddingY={1}
	{width}
	flexShrink={0}>{@render children()}</box
>
