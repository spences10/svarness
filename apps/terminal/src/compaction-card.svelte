<script lang="ts">
	import type { Compaction } from '@svarness/core';
	import { MarkdownDocument } from '@svarness/markdown';
	import { compaction_label, type Theme } from '@svarness/view';
	import { MouseButton } from 'opentui-svelte/core';
	import Markdown from './markdown.svelte';

	let {
		compaction,
		open,
		theme,
		width = 80,
	}: {
		compaction: Compaction;
		// Ctrl+T flips every card and thinking block; a click flips this one.
		open: boolean;
		theme: Theme;
		width?: number;
	} = $props();

	let flipped = $state(false);
	const shown = $derived(open !== flipped);

	const doc = $derived(
		shown ? MarkdownDocument.parse(compaction.summary) : undefined,
	);
</script>

<!-- Above the first kept message: the turns before it reach the model as this summary. -->
<box
	marginTop={1}
	paddingX={1}
	border={['left']}
	borderColor={theme.muted}
	flexShrink={0}
>
	<text
		fg={theme.muted}
		selectable={false}
		content={`${shown ? '▾' : '▸'} ${compaction_label(compaction)}${shown ? '' : ' · click to read the summary'}`}
		onMouseDown={(e) => {
			if (e.button === MouseButton.LEFT) flipped = !flipped;
		}}
	></text>
	{#if doc}
		<Markdown node={doc.root} {theme} fg={theme.muted} {width} />
	{/if}
</box>
