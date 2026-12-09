<script lang="ts">
	import type { Widget } from '@svarness/core';
	import type { Theme } from '@svarness/view';
	import { scroll_options } from '../scroll-bar.ts';
	import { pin_column_text_width, pin_column_width } from './pins.ts';
	import WidgetBox from './widget-box.svelte';

	let {
		widgets,
		theme,
		onclose,
	}: {
		widgets: readonly Widget[];
		theme: Theme;
		onclose: (id: number) => void;
	} = $props();
</script>

<scrollbox
	width={pin_column_width}
	flexShrink={0}
	marginLeft={1}
	scrollX={false}
	scrollbarOptions={scroll_options(theme, theme.background)}
>
	{#each widgets as widget (widget.id)}
		<WidgetBox
			{widget}
			{theme}
			width={pin_column_text_width}
			onclose={() => onclose(widget.id)}
		/>
	{/each}
</scrollbox>
