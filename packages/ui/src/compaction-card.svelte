<script lang="ts">
	import type { Compaction } from '@svarness/domain';
	import { MarkdownDocument } from '@svarness/markdown';
	import {
		compaction_label,
		type CodeColors,
	} from '@svarness/presentation';
	import ActivityRow from './activity-row.svelte';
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

	const { Box } = get_primitives();
</script>

<Box marginTop={1} {...bordered_frame(theme.muted)}>
	<ActivityRow {theme} {open} inline tone="muted">
		{#snippet label(shown)}
			{compaction_label(compaction)}{shown
				? ''
				: '. Click to read the summary.'}
		{/snippet}
		{const doc = $derived(MarkdownDocument.parse(compaction.summary))}
		<Markdown node={doc.root} {theme} fg={theme.muted} {width} />
	</ActivityRow>
</Box>
