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

<kbd
	bind:this={ref}
	data-slot="kbd"
	class={cn(
		'pointer-events-none inline-flex h-5 min-w-5 items-center justify-center rounded-sm bg-background px-1 text-xs text-muted-foreground select-none',
		class_name,
	)}
	{...rest}
>
	{@render children?.()}
</kbd>
