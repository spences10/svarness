<script lang="ts">
	import type { Compaction } from '@svarness/domain';
	import { MarkdownDocument } from '@svarness/markdown';
	import {
		compaction_label,
		type CodeColors,
	} from '@svarness/presentation';
	import ActivityRow from './activity-row.svelte';
	import Markdown from './markdown.svelte';
	import { get_primitives } from './primitives.ts';

	let {
		compaction,
		theme,
		width = 80,
	}: {
		compaction: Compaction;
		theme: CodeColors;
		width?: number;
	} = $props();

	const { Box } = get_primitives();
</script>

<Box marginTop={1} flexShrink={0}>
	<ActivityRow
		item="compaction"
		{theme}
		summary={compaction_label(compaction)}
		tone="muted"
	>
		{const doc = $derived(MarkdownDocument.parse(compaction.summary))}
		<Markdown
			node={doc.root}
			{theme}
			fg={theme.muted}
			width={width - 2}
		/>
	</ActivityRow>
</Box>
