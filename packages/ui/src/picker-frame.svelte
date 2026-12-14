<script lang="ts">
	import type { ThemeColors } from '@svarness/presentation';
	import type { Snippet } from 'svelte';
	import { get_primitives, type BoxProps } from './primitives.ts';

	let {
		title,
		theme,
		width = 72,
		height,
		footer,
		children,
	}: {
		title: string;
		theme: ThemeColors;
		width?: number;
		height?: BoxProps['height'];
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
	{height}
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
