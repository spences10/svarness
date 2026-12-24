<script lang="ts">
	import { cn, type WithElementRef } from '#lib/utils.ts';
	import type { HTMLAttributes } from 'svelte/elements';

	let {
		ref = $bindable(null),
		class: class_name,
		children,
		...rest
	}: WithElementRef<HTMLAttributes<HTMLDivElement>> = $props();
</script>

<div
	bind:this={ref}
	data-slot="sheet-header"
	class={cn(
		'sticky top-0 z-10 mb-4 flex items-center justify-between gap-2 border-b border-border bg-background py-4',
		class_name,
	)}
	{...rest}
>
	{@render children?.()}
</div>
