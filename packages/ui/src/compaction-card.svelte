<script lang="ts">
	import type { Compaction } from '@svarness/core';
	import { MarkdownDocument } from '@svarness/markdown';
	import { compaction_label, type CodeColors } from '@svarness/view';
	import Markdown from './markdown.svelte';
	import { get_primitives } from './primitives.ts';

	let {
		compaction,
		open,
		theme,
		width = 80,
	}: {
		compaction: Compaction;
		// Ctrl+T flips every card and thinking block; a click flips this one.
		open: boolean;
		theme: CodeColors;
		width?: number;
	} = $props();

	const { Box, Text } = get_primitives();

	let flipped = $state(false);
	const shown = $derived(open !== flipped);

	const doc = $derived(
		shown ? MarkdownDocument.parse(compaction.summary) : undefined,
	);
</script>

<!-- Above the first kept message: the turns before it reach the model as this summary. -->
<Box
	marginTop={1}
	paddingX={1}
	border={['left']}
	borderColor={theme.muted}
	flexShrink={0}
>
	<Text
		fg={theme.muted}
		content={`${shown ? '▾' : '▸'} ${compaction_label(compaction)}${shown ? '' : ' · click to read the summary'}`}
		expanded={shown}
		onclick={() => (flipped = !flipped)}
	/>
	{#if doc}
		<Markdown node={doc.root} {theme} fg={theme.muted} {width} />
	{/if}
</Box>
