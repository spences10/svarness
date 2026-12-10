<script lang="ts">
	// Test-only: a widget card drawn with the page's primitives, as the pinned column does.
	import type { WidgetRecord } from '@svarness/core';
	import { set_primitives } from '@svarness/ui';
	import WidgetBox from '@svarness/ui/widget-box.svelte';
	import { css_code_colors } from '@svarness/view';
	import { web_primitives } from '../primitives/index.ts';

	let {
		widget,
		onclose,
	}: { widget: WidgetRecord; onclose?: () => void } = $props();

	set_primitives(web_primitives());
</script>

<WidgetBox {widget} theme={css_code_colors} {onclose} />
