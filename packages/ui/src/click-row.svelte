<script lang="ts">
	import type { ThemeColors } from '@svarness/presentation';
	import type { Snippet } from 'svelte';
	import { get_primitives } from './primitives.ts';

	let {
		summary,
		theme,
		fg,
		open = false,
		brief = false,
		flipped = $bindable(false),
		children,
	}: {
		flipped?: boolean;
		// Activity rows use the chevron alone, without a hint or inset.
		brief?: boolean;
		summary: string;
		theme: ThemeColors;
		fg?: string;
		// Ctrl+T flips every row; a click flips one.
		open?: boolean;
		// The body, drawn under the row while it is open.
		children?: Snippet;
	} = $props();

	const { Box, Text, Span } = get_primitives();

	const shown = $derived(open !== flipped);

	function toggle() {
		flipped = !flipped;
	}
</script>

{#if brief}
	<Text
		fg={fg ?? theme.accent}
		content={`${shown ? '▾' : '▸'} ${summary}`}
		onclick={toggle}
		wrap
	/>
	{#if shown}{@render children?.()}{/if}
{:else}
	<Box flexShrink={0}>
		<Box flexShrink={0} onclick={toggle}>
			<Text fg={fg ?? theme.accent}
				>{shown ? '▾ ' : '▸ '}{summary}<Span fg={theme.muted}
					>{shown
						? ' (click to collapse)'
						: ' (click to expand)'}</Span
				></Text
			>
		</Box>
		{#if shown && children}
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
{/if}
