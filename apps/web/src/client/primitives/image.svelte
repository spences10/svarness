<script lang="ts">
	import type { ImageProps } from '@svarness/ui';
	import Text from './text.svelte';

	let { hash, label, fg }: ImageProps = $props();
</script>

{#if hash}
	<img
		src="/images/{hash}"
		alt={label}
		loading="lazy"
		style="display:block;max-width:12rem;max-height:8rem;border:1px solid var(--border);border-radius:4px;margin-top:0.4rem"
	/>
{/if}
<Text {fg} content={label} />
