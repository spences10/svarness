<script lang="ts">
	import { cn, type WithElementRef } from '#lib/utils.ts';
	import type { HTMLOlAttributes } from 'svelte/elements';

	let {
		ref = $bindable(null),
		class: class_name,
		children,
		...rest
	}: WithElementRef<HTMLOlAttributes> = $props();
</script>

<ol
	bind:this={ref}
	data-slot="breadcrumb-list"
	class={cn(
		'm-0 flex list-none flex-wrap items-center gap-1.5 p-0 text-[0.8rem] text-muted-foreground',
		class_name,
	)}
	{...rest}
>
	{@render children?.()}
</ol>
