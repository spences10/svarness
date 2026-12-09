<script lang="ts">
	import type { Thinking } from '@svarness/core';
	import { MarkdownDocument } from '@svarness/markdown';
	import { MouseButton } from 'opentui-svelte/core';
	import {
		no_reasoning_text,
		waiting_text,
		type Theme,
	} from '@svarness/view';
	import { now } from './clock.svelte.ts';
	import Markdown from './markdown.svelte';
	import { thinking_view } from './thinking.ts';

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
		theme: Theme;
		width?: number;
	} = $props();

	const active = $derived(streaming && thinking.ms === undefined);

	// The clock only ticks while a reply is still thinking.
	const elapsed = $derived(
		thinking.ms ??
			(active ? Math.max(0, now() - thinking.started_at) : 0),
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
	<box marginTop={1} flexShrink={0} paddingLeft={1}>
		<text
			fg={theme.muted}
			content={view.header}
			selectable={false}
			onMouseDown={(e) => {
				if (e.button === MouseButton.LEFT) flipped = !flipped;
			}}
		></text>
		{#if doc}
			<Markdown node={doc.root} {theme} fg={theme.muted} {width} />
		{:else if shown && view.empty}
			<text
				fg={theme.muted}
				content={active ? waiting_text : no_reasoning_text}
			></text>
		{/if}
	</box>
{/if}
