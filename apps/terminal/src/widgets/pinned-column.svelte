<script lang="ts">
	import {
		pin_column_text_width,
		pin_column_width,
	} from '@svarness/app/widgets/pins';
	import type { Widget } from '@svarness/core';
	import { set_primitives } from '@svarness/ui';
	import PinnedColumn from '@svarness/ui/pinned-column.svelte';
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

<PinnedColumn
	{widgets}
	{theme}
	{onclose}
	background={theme.background}
	width={pin_column_width}
	text_width={pin_column_text_width}
	indent={1}
/>
