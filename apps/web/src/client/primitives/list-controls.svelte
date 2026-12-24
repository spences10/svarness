<script
	lang="ts"
	generics="Order extends string, Kind extends string"
>
	import Button from '#lib/components/ui/button/button.svelte';
	import Input from '#lib/components/ui/input/input.svelte';
	import Kbd from '#lib/components/ui/kbd/kbd.svelte';
	import Label from '#lib/components/ui/label/label.svelte';
	import * as NativeSelect from '#lib/components/ui/native-select/index.ts';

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

<Input
	type="search"
	aria-label={placeholder}
	{placeholder}
	bind:value={query}
/>
<Label>
	Sort <NativeSelect.Root bind:value={order}>
		{#each orders as item (item)}<NativeSelect.Option value={item}>
				{item}
			</NativeSelect.Option>{/each}
	</NativeSelect.Root>
</Label>
<Label>
	Type <NativeSelect.Root bind:value={kind}>
		{#each kinds as item (item)}<NativeSelect.Option value={item}>
				{item}
			</NativeSelect.Option>{/each}
	</NativeSelect.Root>
</Label>
<Button aria-keyshortcuts="a" onclick={ontoggle}>
	{expanded ? 'Collapse all' : 'Expand all'}
	<Kbd>a</Kbd>
</Button>
