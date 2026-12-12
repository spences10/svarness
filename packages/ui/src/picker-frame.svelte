<script lang="ts">
	import type { ThemeColors } from '@svarness/view';
	import type { Snippet } from 'svelte';
	import { get_primitives } from './primitives.ts';

	let {
		title,
		theme,
		width = 72,
		children,
	}: {
		title: string;
		theme: ThemeColors;
		width?: number;
		children: Snippet;
	} = $props();

	const { Box } = get_primitives();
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
</Box>
