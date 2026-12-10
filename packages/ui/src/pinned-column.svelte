<script lang="ts">
	import type { WidgetRecord } from '@svarness/core';
	import {
		pinned_widgets_text,
		type CodeColors,
	} from '@svarness/view';
	import { get_primitives } from './primitives.ts';
	import WidgetBox from './widget-box.svelte';

	let {
		widgets,
		theme,
		onclose,
		background,
		width,
		text_width,
		indent,
	}: {
		widgets: readonly WidgetRecord[];
		theme: CodeColors;
		onclose: (id: number) => void;
		// The colour the column sits on, which the scroll bar's track takes.
		background?: string;
		// Cells across, with `text_width` for the widgets' text and `indent`
		// cells from what is to its left. Without them the column fills what its
		// parent gives it.
		width?: number;
		text_width?: number;
		indent?: number;
	} = $props();

	const { Scroll } = get_primitives();
</script>

<Scroll
	{width}
	marginLeft={indent}
	flexShrink={0}
	flexGrow={width === undefined ? 1 : undefined}
	label={pinned_widgets_text}
	scrollbar={{
		thumb: theme.muted,
		track: background ?? theme.surface,
	}}
>
	{#each widgets as widget (widget.id)}
		<WidgetBox
			{widget}
			{theme}
			width={text_width}
			onclose={() => onclose(widget.id)}
		/>
	{/each}
</Scroll>
