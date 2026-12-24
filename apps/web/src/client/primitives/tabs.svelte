<script lang="ts" generics="T extends string">
	import * as Tabs from '#lib/components/ui/tabs/index.ts';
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

	const selected = $derived(
		items.findIndex((item) => item.id === value),
	);

	function select(id: string) {
		const item = items.find((item) => item.id === id);

		if (item) onchange(item.id);
	}
</script>

<Tabs.Root {value} onValueChange={select}>
	<Tabs.List aria-label={label}>
		<span
			class="tab-highlight"
			aria-hidden="true"
			style:--selected={selected}
		></span>
		{#each items as item, index (item.id)}
			<Tabs.Trigger
				value={item.id}
				style={`grid-column: ${index + 1}`}
			>
				{item.label}
				{#if item.count !== undefined}<small>{item.count}</small>{/if}
			</Tabs.Trigger>
		{/each}
	</Tabs.List>
	{#each items as item (item.id)}
		<Tabs.Content value={item.id}>
			{#if item.id === value}{@render children(item.id)}{/if}
		</Tabs.Content>
	{/each}
</Tabs.Root>
