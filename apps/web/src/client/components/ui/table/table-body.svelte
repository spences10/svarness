<script lang="ts">
	import { cn, type WithElementRef } from '#lib/utils.ts';
	import type { HTMLAttributes } from 'svelte/elements';

	let {
		ref = $bindable(null),
		class: class_name,
		children,
		...rest
	}: WithElementRef<
		HTMLAttributes<HTMLTableSectionElement>
	> = $props();
</script>

<tbody
	bind:this={ref}
	data-slot="table-body"
	class={cn('align-middle', class_name)}
	{...rest}
>
	{@render children?.()}
</tbody>
