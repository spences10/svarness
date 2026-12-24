<script lang="ts">
	import { cn, type WithElementRef } from '#lib/utils.ts';
	import type { HTMLAttributes } from 'svelte/elements';

	let {
		ref = $bindable(null),
		class: class_name,
		children,
		...rest
	}: WithElementRef<HTMLAttributes<HTMLElement>> = $props();
</script>

<header
	bind:this={ref}
	data-slot="card-header"
	class={cn(
		'mb-4 flex flex-wrap items-center gap-2.5 text-[0.82rem]',
		class_name,
	)}
	{...rest}
>
	{@render children?.()}
</header>
