<!-- A code fence in a markdown document, with a button to copy it. -->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import CopyButton from './copy-button.svelte';

	type Props = {
		/** The code as written. */
		code: string;
		/** The highlighted `<pre>`. */
		children: Snippet;
	};

	let { code, children }: Props = $props();
</script>

<div class="fence">
	{@render children()}
	<CopyButton value={code} label="Copy code" class="fence-copy" />
</div>

<style>
	.fence {
		position: relative;
	}

	.fence :global(.fence-copy) {
		position: absolute;
		inset-block-start: 0.5rem;
		inset-inline-end: 0.5rem;
		opacity: 0;
	}

	.fence:hover :global(.fence-copy),
	.fence:focus-within :global(.fence-copy) {
		opacity: 1;
	}

	@media (pointer: coarse) {
		.fence :global(.fence-copy) {
			opacity: 1;
		}
	}
</style>
