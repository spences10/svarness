<script lang="ts">
	import { set_primitives, set_view_theme } from '@svarness/ui';
	import type { Theme } from '@svarness/presentation';
	import type { ViewData } from '@svarness/views';
	import type { ViewComponent } from '../views.ts';
	import { terminal_primitives } from '../primitives/index.ts';

	// Draws one compiled view the way a reply does, for tests. `shown` is a
	// $state object, so a test can change the data the view is showing.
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

	set_view_theme(() => theme);
</script>

<View data={shown.data} />
