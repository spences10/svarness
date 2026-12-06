<script lang="ts">
	import type { Thinking } from '@svarness/core';
	import type { Theme } from '@svarness/view';
	import { now } from './clock.svelte';
	import { thinking_view } from './thinking';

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

	const view = $derived(
		thinking_view(thinking, elapsed, active, open, width),
	);
</script>

{#if view.visible}
	<box marginTop={1} flexShrink={0} paddingLeft={1}>
		<text fg={theme.muted} content={view.header}></text>
		{#if open && thinking.text.trim()}
			<text
				fg={theme.muted}
				wrapMode="word"
				content={thinking.text.trim()}
			></text>
		{/if}
	</box>
{/if}
