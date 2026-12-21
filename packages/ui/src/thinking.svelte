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
	import { ticker } from './ticker.ts';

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

	// Thinking is its own Markdown document, not a source of reply activity.
	set_reply_parts(undefined);

	const { Box, text_width } = get_primitives();

	const text = $derived(thinking.text);
	const active = $derived(streaming && thinking.ms === undefined);

	const tick = ticker(1000);

	const elapsed = $derived.by(() => {
		if (thinking.ms !== undefined) return thinking.ms;

		if (!active) return 0;

		tick();

		return Math.max(0, Date.now() - thinking.started_at);
	});
</script>

<Box flexShrink={0} paddingLeft={1}>
	<ActivityRow {theme} {open} inline tone="muted">
		{#snippet label(shown, marker)}
			{thinking_header(
				text,
				elapsed,
				active,
				shown,
				width - text_width(marker),
				text_width,
			)}
		{/snippet}
		{const doc = $derived(MarkdownDocument.parse(text.trim()))}
		<Markdown node={doc.root} {theme} fg={theme.muted} {width} />
	</ActivityRow>
</Box>
