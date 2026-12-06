<!-- Text with the words of a search marked. -->
<script lang="ts">
	import { marked_parts } from '#lib/docs/highlight.ts';

	let { text, query }: { text: string; query: string } = $props();

	const parts = $derived(marked_parts(text, query));
</script>

{#each parts as part, index (index)}{#if part.found}<mark
			>{part.text}</mark
		>{:else}{part.text}{/if}{/each}

<style>
	mark {
		background: color-mix(in srgb, var(--warning) 35%, transparent);
		color: inherit;
	}
</style>
