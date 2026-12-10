<script lang="ts">
	import { scroll_options } from '@svarness/app/scroll-bar';
	import {
		pin_column_text_width,
		pin_column_width,
	} from '@svarness/app/widgets/pins';
	import type { Widget } from '@svarness/core';
	import { set_primitives } from '@svarness/ui';
	import WidgetBox from '@svarness/ui/widget-box.svelte';
	import type { Theme } from '@svarness/view';
	import { terminal_primitives } from '../primitives/index.ts';

	let {
		widgets,
		theme,
		onclose,
	}: {
		widgets: readonly Widget[];
		theme: Theme;
		onclose: (id: number) => void;
	} = $props();

	set_primitives(terminal_primitives());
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
