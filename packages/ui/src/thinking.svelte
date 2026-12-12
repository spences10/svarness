<script lang="ts">
	import type { Thinking } from '@svarness/core';
	import { MarkdownDocument } from '@svarness/markdown';
	import {
		no_reasoning_text,
		now,
		thinking_view,
		waiting_text,
		type CodeColors,
	} from '@svarness/view';
	import Markdown from './markdown.svelte';
	import { get_primitives } from './primitives.ts';

	let {
		thinking,
		streaming,
		open,
		theme,
		width = 80,
	}: {
		thinking: Thinking;
		streaming: boolean;
		open: boolean;
		theme: CodeColors;
		width?: number;
	} = $props();

	const { Box, Text } = get_primitives();

	const active = $derived(streaming && thinking.ms === undefined);

	const elapsed = $derived(
		active
			? Math.max(0, now() - thinking.started_at)
			: (thinking.ms ?? 0),
	);

	// Clicking the header flips this block; Ctrl+T flips `open` for every block.
	let flipped = $state(false);
	const shown = $derived(open !== flipped);

	const view = $derived(
		thinking_view(thinking, elapsed, active, shown, width),
	);

	const text = $derived(thinking.text.trim());

	const doc = $derived(
		shown && text ? MarkdownDocument.parse(text) : undefined,
	);
</script>

{#if view.visible}
	<Box marginTop={1} flexShrink={0} paddingLeft={1}>
		<Text
			fg={theme.muted}
			content={view.header}
			expanded={shown}
			onclick={() => (flipped = !flipped)}
		/>
		{#if doc}
			<Markdown node={doc.root} {theme} fg={theme.muted} {width} />
		{:else if shown && view.empty}
			<Text
				fg={theme.muted}
				content={active ? waiting_text : no_reasoning_text}
			/>
		{/if}
	</Box>
{/if}
