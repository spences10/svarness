<script lang="ts">
	import { cn, type WithElementRef } from '#lib/utils.ts';
	import ChevronRightIcon from '@lucide/svelte/icons/chevron-right';
	import type { HTMLLiAttributes } from 'svelte/elements';

	let {
		ref = $bindable(null),
		class: class_name,
		children,
		...rest
	}: WithElementRef<HTMLLiAttributes> = $props();
</script>

<li
	bind:this={ref}
	data-slot="breadcrumb-separator"
	role="presentation"
	aria-hidden="true"
	class={cn('[&>svg]:size-3.5', class_name)}
	{...rest}
>
	{#if children}
		{@render children?.()}
	{:else}
		<ChevronRightIcon />
	{/if}
</li>
