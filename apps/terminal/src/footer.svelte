<script lang="ts">
	import { clip_label } from '@svarness/app/status';
	import { string_width } from '@svarness/app/string-width';
	import { context_meter, type ChatMessage } from '@svarness/core';
	import { meter_text, type Theme } from '@svarness/view';
	import { use_dimensions } from './dimensions.ts';

	let {
		theme,
		hint,
		messages,
	}: {
		theme: Theme;
		// The key line, or the copy notice.
		hint: string;
		messages: readonly ChatMessage[];
	} = $props();

	const dimensions = use_dimensions();

	// How full the context was at the last request. Absent: nothing shows.
	const meter = $derived(context_meter(messages));
	const shown = $derived(meter ? meter_text(meter) : '');

	// The meter keeps its place; the hints give up columns first, cut to
	// what is left after the padding and a gap.
	const room = $derived(
		dimensions.width - string_width(shown) - (shown ? 5 : 4),
	);
</script>

<box
	flexDirection="row"
	height={1}
	flexShrink={0}
	justifyContent="space-between"
>
	<text fg={theme.muted} content={clip_label(hint, room)}></text>
	{#if shown}
		<text
			fg={meter?.warn ? theme.warning : theme.muted}
			content={shown}
		></text>
	{/if}
</box>
