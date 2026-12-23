<script lang="ts">
	import type { CodeColors } from '@svarness/presentation';
	import ActivityRow from './activity-row.svelte';
	import { get_primitives } from './primitives.ts';

	let { text, theme }: { text: string; theme: CodeColors } = $props();
	const { Box, Text } = get_primitives();
	const split = $derived(text.indexOf('\n'));
</script>

<Box marginTop={1} flexShrink={0}>
	{#if split > 0 && split < text.length - 1}
		<ActivityRow item="notice" summary={text.slice(0, split)} {theme}>
			<Text
				fg={theme.text}
				content={text.slice(split + 1)}
				pre
				wrap
			/>
		</ActivityRow>
	{:else}
		<Text fg={theme.text} content={text} pre wrap />
	{/if}
</Box>
