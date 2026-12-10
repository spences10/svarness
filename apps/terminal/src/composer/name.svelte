<script lang="ts">
	import type { AppServices } from '@svarness/app/services';
	import { name_label } from '@svarness/app/status';
	import type { Theme } from '@svarness/view';
	import { use_dimensions } from '../dimensions.ts';

	// The session's name on the composer's top border, at the right. Sits
	// inside the composer box, whose border row is one above its content.
	let {
		services,
		title,
		theme,
	}: {
		services?: Pick<AppServices, 'session_name'>;
		// The text on the left of the same border, cut to the room the border
		// has: the status, and the lines the composer hides.
		title: string;
		theme: Theme;
	} = $props();

	const dimensions = use_dimensions();

	const label = $derived(
		name_label(
			services?.session_name?.() ?? '',
			title,
			dimensions.width,
		),
	);
</script>

{#if label}<text
		position="absolute"
		top={-1}
		right={1}
		fg={theme.muted}
		content={label}
	></text>{/if}
