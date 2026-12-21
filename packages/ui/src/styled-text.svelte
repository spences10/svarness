<script lang="ts">
	import {
		styled_text,
		type ThemedText,
	} from '@svarness/presentation';
	import type { Snippet } from 'svelte';
	import { bordered_frame, get_primitives } from './primitives.ts';

	let props: ThemedText & {
		pre?: boolean;
		onclick?: () => void;
		children?: Snippet;
	} = $props();

	const { Box, Text, Span, text_width } = get_primitives();
	const shown = $derived(styled_text(props, text_width));
</script>

{#snippet content()}
	<Text
		pre={props.pre ?? true}
		wrap={props.wrap}
		fg={shown.fg}
		onclick={props.onclick}
	>
		{#each shown.spans as span, i (i)}<Span {...span.style}>
				{span.text}
			</Span>{/each}{@render props.children?.()}
	</Text>
{/snippet}

{#if shown.label !== undefined}
	<Box {...bordered_frame(props.theme.border, props.theme)}>
		{#if shown.label}<Text
				fg={props.theme.muted}
				content={shown.label}
			/>{/if}
		{@render content()}
	</Box>
{:else}
	{@render content()}
{/if}
