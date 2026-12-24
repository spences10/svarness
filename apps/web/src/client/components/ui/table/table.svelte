<script lang="ts">
	import { cn, type WithElementRef } from '#lib/utils.ts';
	import type { HTMLTableAttributes } from 'svelte/elements';

	let {
		ref = $bindable(null),
		class: class_name,
		children,
		...rest
	}: WithElementRef<HTMLTableAttributes> = $props();
</script>

<div
	data-slot="table-container"
	class="relative w-full overflow-x-auto"
>
	<table
		bind:this={ref}
		data-slot="table"
		class={cn('w-full border-collapse text-left', class_name)}
		{...rest}
	>
		{@render children?.()}
	</table>
</div>
