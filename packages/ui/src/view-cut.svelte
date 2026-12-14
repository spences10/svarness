<script lang="ts">
	import { view_cut_text } from '@svarness/presentation';
	import { get_primitives } from './primitives.ts';
	import { view_theme } from './views.ts';

	// Every compiled view ends with one of these; it says nothing unless a
	// list was shortened.
	let { cut }: { cut?: unknown } = $props();

	const { Text } = get_primitives();
	const theme = view_theme();
</script>

{#if cut === true}<Text
		fg={theme().warning}
		content={view_cut_text}
	/>{/if}
