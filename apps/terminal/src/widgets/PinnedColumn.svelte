<script lang="ts">
	import type { Widget } from '@svarness/core';
	import type { Theme } from '@svarness/view';
	import { PIN_COLUMN_WIDTH } from './pins';
	import WidgetBox from './WidgetBox.svelte';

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
	width={PIN_COLUMN_WIDTH}
	flexShrink={0}
	marginLeft={1}
	scrollX={false}
>
	{#each widgets as widget (widget.id)}
		<WidgetBox {widget} {theme} onclose={() => onclose(widget.id)} />
	{/each}
</scrollbox>
