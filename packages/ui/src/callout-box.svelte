<script lang="ts">
	import type { ThemeColors } from '@svarness/presentation';
	import type { Snippet } from 'svelte';
	import { get_primitives } from './primitives.ts';

	let {
		kind,
		theme,
		title,
		children,
	}: {
		kind?: unknown;
		theme: ThemeColors;
		title?: string;
		children: Snippet;
	} = $props();

	const { Box, Text } = get_primitives();

	const { color, label } = $derived.by(() => {
		if (kind === 'tip') return { color: theme.success, label: 'Tip' };

		if (kind === 'warning')
			return { color: theme.warning, label: 'Warning' };

		if (kind === 'danger')
			return { color: theme.danger, label: 'Danger' };

		return { color: theme.accent, label: 'Info' };
	});
</script>

<Box
	flexShrink={0}
	border={['left']}
	borderColor={color}
	paddingX={1}
	backgroundColor={theme.surface}
>
	<Text fg={color} bold content={title || label} />
	{@render children()}
</Box>
