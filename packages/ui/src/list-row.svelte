<script lang="ts">
	import type { ThemeColors } from '@svarness/presentation';
	import type { Snippet } from 'svelte';
	import { get_primitives } from './primitives.ts';

	let {
		active,
		theme,
		content,
		onclick,
		children,
	}: {
		active: boolean;
		/** A panel's theme, whose background stands out from the panel. */
		theme: ThemeColors;
		content?: string;
		onclick?: () => void;
		children?: Snippet;
	} = $props();

	const { Box, Text } = get_primitives();
</script>

<Box
	paddingLeft={2}
	flexShrink={0}
	backgroundColor={active ? theme.background : undefined}
	{onclick}
>
	<Text
		pre
		selectable={false}
		fg={active ? theme.accent : theme.text}
		{content}
		{children}
	/>
</Box>
