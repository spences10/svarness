<script lang="ts">
	import { Tabs as TabsPrimitive } from 'bits-ui';
	import { cn } from '#lib/utils.ts';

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
		'inline-flex items-center justify-center gap-2.5 rounded-[0.625rem] border border-transparent px-3 py-2 font-mono text-sm font-medium whitespace-nowrap transition-colors hover:bg-background hover:text-link disabled:opacity-50 aria-selected:border-link aria-selected:bg-background aria-selected:text-link',
		class_name,
	)}
	{...rest}
/>
