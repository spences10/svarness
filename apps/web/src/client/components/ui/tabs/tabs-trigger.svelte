<script lang="ts">
	import { cn } from '#lib/utils.ts';
	import { Tabs as TabsPrimitive } from 'bits-ui';

	let {
		ref = $bindable(null),
		class: class_name,
		...rest
	}: TabsPrimitive.TriggerProps = $props();
</script>

<TabsPrimitive.Trigger
	bind:ref
	data-slot="tabs-trigger"
	class={cn(
		'relative row-start-1 inline-flex items-center justify-center gap-1 rounded-md border border-solid border-transparent bg-transparent px-3 py-1.5 max-sm:flex-col max-sm:gap-0 max-sm:px-0 max-sm:text-[clamp(0.625rem,3.2vw,0.875rem)] text-muted-foreground hover:text-primary aria-selected:text-primary',
		class_name,
	)}
	{...rest}
/>
