<script lang="ts" generics="T extends string">
	// The site's shadcn-svelte Tabs, styled by data-slot in the twin's app.css.
	import { Tabs as TabsPrimitive } from 'bits-ui';
	import type { Snippet } from 'svelte';

	let {
		label,
		items,
		value,
		onchange,
		children,
	}: {
		label: string;
		items: readonly { id: T; label: string; count?: number }[];
		value: T;
		onchange: (id: T) => void;
		children: Snippet<[T]>;
	} = $props();

	function select(id: string) {
		const item = items.find((item) => item.id === id);

		if (item) onchange(item.id);
	}
</script>

<TabsPrimitive.Root data-slot="tabs" {value} onValueChange={select}>
	<TabsPrimitive.List data-slot="tabs-list" aria-label={label}>
		{#each items as item (item.id)}
			<TabsPrimitive.Trigger data-slot="tabs-trigger" value={item.id}>
				{item.label}
				{#if item.count !== undefined}<small>{item.count}</small>{/if}
			</TabsPrimitive.Trigger>
		{/each}
	</TabsPrimitive.List>
	{#each items as item (item.id)}
		<TabsPrimitive.Content data-slot="tabs-content" value={item.id}>
			{#if item.id === value}{@render children(item.id)}{/if}
		</TabsPrimitive.Content>
	{/each}
</TabsPrimitive.Root>
