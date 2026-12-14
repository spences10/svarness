<script lang="ts">
	import { doc_commands } from '#lib/messaging.ts';
	import { package_manager } from '#lib/package-manager.svelte.ts';
	import type { Snippet } from 'svelte';
	import CopyButton from './copy-button.svelte';

	let { code, children }: { code: string; children: Snippet } =
		$props();

	const command = $derived(
		doc_commands(code, package_manager.current),
	);
</script>

<div class="group relative">
	{@render children()}
	<CopyButton
		value={command}
		label="Copy code"
		class="absolute inset-e-2 top-2 bg-card opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 pointer-coarse:opacity-100"
	/>
</div>
