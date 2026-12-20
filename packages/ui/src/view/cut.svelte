<script lang="ts">
	import { view_cut_text } from '@svarness/presentation';
	import { block_theme, get_primitives } from '../primitives.ts';

	let { cut }: { cut?: unknown } = $props();

	const { Text } = get_primitives();
	const theme = block_theme();
</script>

{#if cut === true}
	<Text fg={theme().warning} content={view_cut_text} />
{/if}
