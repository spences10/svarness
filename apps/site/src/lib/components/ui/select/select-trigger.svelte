<script lang="ts">
	import { cn, type WithoutChild } from '#lib/utils.ts';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import { Select as SelectPrimitive } from 'bits-ui';

	let {
		ref = $bindable(null),
		class: class_name,
		children,
		...rest
	}: WithoutChild<SelectPrimitive.TriggerProps> = $props();
</script>

<SelectPrimitive.Trigger
	bind:ref
	data-slot="select-trigger"
	class={cn(
		'flex items-center justify-between gap-2 rounded-lg border border-input bg-card px-3 py-2.5 text-sm whitespace-nowrap transition-colors select-none hover:border-primary focus-visible:border-ring disabled:cursor-not-allowed disabled:opacity-50',
		class_name,
	)}
	{...rest}
>
	{@render children?.()}
	<ChevronDown
		class="size-4 shrink-0 text-muted-foreground"
		aria-hidden="true"
	/>
</SelectPrimitive.Trigger>
