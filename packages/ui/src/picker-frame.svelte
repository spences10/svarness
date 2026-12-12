<script lang="ts">
	import type { ThemeColors } from '@svarness/view';
	import type { Snippet } from 'svelte';
	import { get_primitives } from './primitives.ts';

	let {
		title,
		theme,
		width = 72,
		footer,
		children,
	}: {
		title: string;
		theme: ThemeColors;
		width?: number;
		footer?: string;
		children: Snippet;
	} = $props();

	const { Box, Text } = get_primitives();
</script>

<Box
	title={` ${title} `}
	titleColor={theme.accent}
	border
	rounded
	borderColor={theme.accent}
	backgroundColor={theme.surface}
	paddingX={2}
	paddingY={1}
	{width}
	max_width="100%"
	flexShrink={0}
>
	{@render children()}
	{#if footer}
		<Box marginTop={1}>
			<Text fg={theme.muted} content={footer} />
		</Box>
	{/if}
</Box>
