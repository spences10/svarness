<script lang="ts">
	import type { Compaction } from '@svarness/domain';
	import { MarkdownDocument } from '@svarness/markdown';
	import {
		compaction_label,
		type CodeColors,
	} from '@svarness/presentation';
	import ClickRow from './click-row.svelte';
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
</script>

<!-- Above the first kept message: the turns before it reach the model as this summary. -->
<Box
	marginTop={1}
	paddingX={1}
	border={['left']}
	borderColor={theme.muted}
	flexShrink={0}
>
	<ClickRow {theme} {open} brief>
		{#snippet header(shown, onclick, marker)}
			<Text
				fg={theme.muted}
				{onclick}
				content={`${marker}${compaction_label(compaction)}${shown ? '' : ' · click to read the summary'}`}
			/>
		{/snippet}
		{@const doc = MarkdownDocument.parse(compaction.summary)}
		<Markdown node={doc.root} {theme} fg={theme.muted} {width} />
	</ClickRow>
</Box>
