<script lang="ts">
	import { Tooltip } from 'bits-ui';
	import type { Snippet } from 'svelte';

	let {
		children: triggers,
	}: { children: Snippet<[typeof Tooltip.Trigger]> } = $props();
</script>

<Tooltip.Provider delayDuration={250}>
	<Tooltip.Root>
		{#snippet children({ payload })}
			{@render triggers(Tooltip.Trigger)}
			<Tooltip.Portal>
				<Tooltip.Content
					role="tooltip"
					data-slot="tooltip-content"
					sideOffset={6}
				>
					{payload}
				</Tooltip.Content>
			</Tooltip.Portal>
		{/snippet}
	</Tooltip.Root>
</Tooltip.Provider>
