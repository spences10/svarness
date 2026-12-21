<script lang="ts">
	import { cn, type WithoutChild } from '#lib/utils.ts';
	import Check from '@lucide/svelte/icons/check';
	import { Select as SelectPrimitive } from 'bits-ui';

	let {
		ref = $bindable(null),
		class: class_name,
		value,
		label,
		children: content,
		...rest
	}: WithoutChild<SelectPrimitive.ItemProps> = $props();
</script>

<SelectPrimitive.Item
	bind:ref
	{value}
	{label}
	data-slot="select-item"
	class={cn(
		'relative flex cursor-pointer items-center rounded-md py-2 ps-2 pe-8 text-sm outline-hidden select-none data-disabled:pointer-events-none data-disabled:opacity-50 data-highlighted:bg-accent data-highlighted:text-accent-foreground',
		class_name,
	)}
	{...rest}
>
	{#snippet children({ selected, highlighted })}
		{#if selected}
			<Check class="absolute inset-e-2 size-4" aria-hidden="true" />
		{/if}
		{#if content}
			{@render content({ selected, highlighted })}
		{:else}
			{label || value}
		{/if}
	{/snippet}
</SelectPrimitive.Item>
