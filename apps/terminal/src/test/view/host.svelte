<script lang="ts">
	import type { Theme } from '@svarness/presentation';
	import { set_block_theme, set_primitives } from '@svarness/ui';
	import type { ViewData } from '@svarness/views';
	import { terminal_primitives } from '../../primitives/index.ts';
	import type { ViewComponent } from '../../views.ts';

	let {
		view: View,
		shown,
		theme,
	}: {
		view: ViewComponent;
		shown: { data: ViewData };
		theme: Theme;
	} = $props();

	set_primitives(terminal_primitives());

	set_block_theme(() => theme);
</script>

<View data={shown.data} />
