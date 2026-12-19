<script lang="ts">
	import type { Compaction } from '@svarness/domain';
	import { MarkdownDocument } from '@svarness/markdown';
	import {
		compaction_label,
		type CodeColors,
	} from '@svarness/presentation';
	import ClickRow from './click-row.svelte';
	import Markdown from './markdown.svelte';
	import { bordered_frame, get_primitives } from './primitives.ts';

	let {
		compaction,
		open,
		theme,
		width = 80,
	}: {
		compaction: Compaction;
		open: boolean;
		theme: CodeColors;
		width?: number;
	} = $props();

	const { Box, Text } = get_primitives();
</script>

<Box marginTop={1} {...bordered_frame(theme.muted)}>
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
