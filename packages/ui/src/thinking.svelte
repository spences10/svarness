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

	const { Box, text_width } = get_primitives();

	const active = $derived(streaming && thinking.ms === undefined);

	const tick = ticker(1000);

	const elapsed = $derived.by(() => {
		if (thinking.ms !== undefined) return thinking.ms;

		if (!active) return 0;

		tick();

		return Math.max(0, Date.now() - thinking.started_at);
	});
</script>

<Box marginTop={1} flexShrink={0} paddingLeft={1}>
	<ActivityRow {theme} {open} inline tone="muted">
		{#snippet label(shown, marker)}
			{thinking_header(
				thinking.text,
				elapsed,
				active,
				shown,
				width - text_width(marker),
				text_width,
			)}
		{/snippet}
		{@const doc = MarkdownDocument.parse(thinking.text.trim())}
		<Markdown node={doc.root} {theme} fg={theme.muted} {width} />
	</ActivityRow>
</Box>
