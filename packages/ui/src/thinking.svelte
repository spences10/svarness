<script lang="ts">
	import type { Thinking } from '@svarness/domain';
	import { MarkdownDocument } from '@svarness/markdown';
	import {
		thinking_header,
		type CodeColors,
	} from '@svarness/presentation';
	import ActivityRow from './activity-row.svelte';
	import Markdown from './markdown.svelte';
	import { get_primitives } from './primitives.ts';
	import { set_reply_parts } from './reply/parts.ts';

	let {
		thinking,
		theme,
		width = 80,
	}: {
		thinking: Thinking;
		theme: CodeColors;
		width?: number;
	} = $props();

	// Thinking is its own Markdown document, not a source of reply activity.
	set_reply_parts(undefined);

	const { Box, text_width } = get_primitives();

	const text = $derived(thinking.text);
</script>

<Box flexShrink={0} paddingLeft={1}>
	<ActivityRow {theme} open inline tone="muted">
		{#snippet label(shown, marker)}
			{thinking_header(text, thinking.ms ?? 0, {
				open: shown,
				width: width - text_width(marker),
				measure: text_width,
			})}
		{/snippet}
		{const doc = $derived(MarkdownDocument.parse(text.trim()))}
		<Markdown node={doc.root} {theme} fg={theme.muted} {width} />
	</ActivityRow>
</Box>
