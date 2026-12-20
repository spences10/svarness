<script lang="ts">
	import { pin_column_text_width } from '@svarness/app/widgets/pins';
	import type { Widget } from '@svarness/core';
	import type { Theme } from '@svarness/presentation';
	import { get_primitives } from '@svarness/ui';
	import PinnedColumn from '@svarness/ui/pinned-column.svelte';
	import { terminal_primitives } from '../../primitives/index.ts';

	let {
		widgets,
		width,
		theme,
		onclose,
	}: {
		widgets: readonly Widget[];
		width: number;
		theme: Theme;
		onclose: (id: number) => void;
	} = $props();

	get_primitives(terminal_primitives);
</script>

<PinnedColumn
	{widgets}
	{theme}
	{onclose}
	background={theme.background}
	{width}
	text_width={pin_column_text_width(width)}
	indent={1}
/>
