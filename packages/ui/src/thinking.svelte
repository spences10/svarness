<script lang="ts">
	import type { Thinking } from '@svarness/domain';
	import { MarkdownDocument } from '@svarness/markdown';
	import {
		thinking_header,
		type CodeColors,
	} from '@svarness/presentation';
	import ClickRow from './click-row.svelte';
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

	const { Box, Text } = get_primitives();

	const active = $derived(streaming && thinking.ms === undefined);

	// Ticks once a second, only while an effect reads it.
	const tick = ticker(1000);

	// The clock only ticks while a reply is still thinking.
	const elapsed = $derived.by(() => {
		if (thinking.ms !== undefined) return thinking.ms;

		if (!active) return 0;

		tick();

		return Math.max(0, Date.now() - thinking.started_at);
	});
</script>

<Box marginTop={1} flexShrink={0} paddingLeft={1}>
	<ClickRow {theme} {open} brief>
		{#snippet header(shown, onclick)}
			<Text
				fg={theme.muted}
				{onclick}
				content={thinking_header(
					thinking.text,
					elapsed,
					active,
					shown,
					width,
				)}
			/>
		{/snippet}
		{@const doc = MarkdownDocument.parse(thinking.text.trim())}
		<Markdown node={doc.root} {theme} fg={theme.muted} {width} />
	</ClickRow>
</Box>
