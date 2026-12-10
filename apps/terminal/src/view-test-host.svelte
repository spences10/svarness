<script lang="ts">
	import { set_primitives, set_view_theme } from '@svarness/ui';
	import type { Theme } from '@svarness/view';
	import type { ViewComponent } from './views.ts';
	import { terminal_primitives } from './primitives/index.ts';

	// Draws one compiled view the way a reply does, for tests.
	let {
		view: View,
		data,
		theme,
	}: { view: ViewComponent; data: unknown; theme: Theme } = $props();

	set_primitives(terminal_primitives());

	set_view_theme(() => theme);
</script>

<View {data} />
