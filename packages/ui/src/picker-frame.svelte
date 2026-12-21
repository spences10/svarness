<script lang="ts">
	import type { KeyHints, ThemeColors } from '@svarness/presentation';
	import type { Snippet } from 'svelte';
	import Hints from './key-hints.svelte';
	import { get_primitives, type BoxProps } from './primitives.ts';

	let {
		title,
		theme,
		compact = false,
		width,
		height,
		footer,
		children,
	}: {
		title?: string;
		compact?: boolean;
		theme: ThemeColors;
		width?: number;
		height?: BoxProps['height'];
		footer?: KeyHints | string;
		children: Snippet;
	} = $props();

	const { Box } = get_primitives();
</script>

<Box
	{title}
	titleColor={theme.accent}
	border
	borderColor={compact ? theme.border : theme.accent}
	backgroundColor={theme.surface}
	paddingX={compact ? 1 : 2}
	paddingY={compact ? 0 : 1}
	width={width ?? (compact ? undefined : 72)}
	{height}
	max_width="100%"
	flexShrink={0}
>
	{@render children()}
	{#if footer}
		<Box marginTop={1}>
			<Hints {theme} hints={footer} />
		</Box>
	{/if}
</Box>
