<script lang="ts">
	import type { CodeColors } from '@svarness/view';
	import type { Snippet } from 'svelte';
	import { get_primitives } from './primitives.ts';

	let {
		summary,
		theme,
		open = false,
		children,
	}: {
		summary: string;
		theme: CodeColors;
		// Ctrl+T flips every row; a click flips one.
		open?: boolean;
		// The body, drawn under the row while it is open.
		children: Snippet;
	} = $props();

	const { Box, Text, Span } = get_primitives();

	// Local UI state only: it is not saved with the message.
	let flipped = $state(false);

	// A function, not $derived: the page's server render reads it before and
	// after a click, and a derived value would keep its first answer.
	const shown = () => open !== flipped;

	const toggle = () => (flipped = !flipped);
</script>

<Box flexShrink={0}>
	<Box flexShrink={0} onclick={toggle} expanded={shown()}>
		<Text fg={theme.accent}
			>{shown() ? '▾ ' : '▸ '}{summary}<Span fg={theme.muted}
				>{shown()
					? ' (click to collapse)'
					: ' (click to expand)'}</Span
			></Text
		>
	</Box>
	{#if shown()}
		<Box
			flexShrink={0}
			border={['left']}
			borderColor={theme.border}
			paddingLeft={1}
		>
			{@render children()}
		</Box>
	{/if}
</Box>
