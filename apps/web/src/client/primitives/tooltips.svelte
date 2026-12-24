<script lang="ts">
	import * as Tooltip from '#lib/components/ui/tooltip/index.ts';
	import type { Snippet } from 'svelte';

	let {
		children: triggers,
	}: { children: Snippet<[typeof Tooltip.Trigger]> } = $props();
</script>

<Tooltip.Provider delayDuration={250}>
	<Tooltip.Root>
		{#snippet children({ payload })}
			{@render triggers(Tooltip.Trigger)}
			<Tooltip.Content role="tooltip" sideOffset={6}>
				{payload}
			</Tooltip.Content>
		{/snippet}
	</Tooltip.Root>
</Tooltip.Provider>
