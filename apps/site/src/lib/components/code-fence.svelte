<script lang="ts">
	import type { Snippet } from 'svelte';
	import CopyButton from './copy-button.svelte';

	let { code, children }: { code: string; children: Snippet } =
		$props();
</script>

<div class="group relative">
	{@render children()}
	<CopyButton
		value={code}
		label="Copy code"
		class="absolute end-2 top-2 bg-card opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 pointer-coarse:opacity-100"
	/>
</div>
