<script
	lang="ts"
	generics="Order extends string, Kind extends string"
>
	let {
		placeholder,
		query = $bindable(),
		order = $bindable(),
		kind = $bindable(),
		orders,
		kinds,
		expanded,
		ontoggle,
	}: {
		placeholder: string;
		query: string;
		order: Order;
		kind: Kind;
		orders: readonly Order[];
		kinds: readonly Kind[];
		expanded: boolean;
		ontoggle: () => void;
	} = $props();
</script>

<input
	type="search"
	aria-label={placeholder}
	{placeholder}
	bind:value={query}
/>
<label>
	Sort <select bind:value={order}>
		{#each orders as item (item)}<option value={item}>
				{item}
			</option>{/each}
	</select>
</label>
<label>
	Type <select bind:value={kind}>
		{#each kinds as item (item)}<option value={item}>
				{item}
			</option>{/each}
	</select>
</label>
<button type="button" aria-keyshortcuts="a" onclick={ontoggle}>
	{expanded ? 'Collapse all' : 'Expand all'} <kbd>a</kbd>
</button>
