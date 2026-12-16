<script lang="ts">
	import { parseColor, StyledText } from 'opentui-svelte/core';

	let {
		corner,
		content,
		fg,
		bg,
	}: {
		corner: 'top-right' | 'bottom-left';
		content: string | { text: string; fg: string }[];
		fg?: string;
		bg?: string;
	} = $props();

	const label = $derived(
		Array.isArray(content)
			? new StyledText(
					content.map((part) => ({
						__isChunk: true,
						text: part.text,
						fg: parseColor(part.fg),
					})),
				)
			: content,
	);
</script>

{#if content.length}<text
		position="absolute"
		{...corner === 'bottom-left'
			? { bottom: -1, left: 1 }
			: { top: -1, right: 1 }}
		{fg}
		{bg}
		content={label}
	></text>{/if}
