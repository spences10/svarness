<script lang="ts">
	import type { ThemeColors } from '@svarness/view';
	import type { Snippet } from 'svelte';
	import { get_primitives } from './primitives.ts';

	let {
		summary,
		theme,
		fg,
		open = false,
		brief = false,
		flipped = $bindable(false),
		oncollapse,
		children,
	}: {
		// A reply also uses this state to fold receipts interleaved with prose.
		flipped?: boolean;
		oncollapse?: () => void;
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

	// A function, not $derived: the page's server render reads it before and
	// after a click, and a derived value would keep its first answer.
	const shown = () => open !== flipped;

	function toggle() {
		if (shown()) oncollapse?.();
		flipped = !flipped;
	}
</script>

{#if brief}
	<Text
		fg={fg ?? theme.accent}
		content={`${shown() ? '▾' : '▸'} ${summary}`}
		onclick={toggle}
		expanded={shown()}
		wrap
	/>
	{#if shown()}{@render children?.()}{/if}
{:else}
	<Box flexShrink={0}>
		<Box flexShrink={0} onclick={toggle} expanded={shown()}>
			<Text fg={fg ?? theme.accent}
				>{shown() ? '▾ ' : '▸ '}{summary}<Span fg={theme.muted}
					>{shown()
						? ' (click to collapse)'
						: ' (click to expand)'}</Span
				></Text
			>
		</Box>
		{#if shown() && children}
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
