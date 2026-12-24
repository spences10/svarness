<script lang="ts">
	import { cn } from '#lib/utils.ts';
	import { Collapsible as CollapsiblePrimitive } from 'bits-ui';

	let {
		ref = $bindable(null),
		class: class_name,
		...rest
	}: CollapsiblePrimitive.TriggerProps = $props();
</script>

<CollapsiblePrimitive.Trigger
	bind:ref
	data-slot="collapsible-trigger"
	class={cn(
		'group inline-flex items-center gap-1 border-0 bg-transparent p-0 text-left text-foreground',
		class_name,
	)}
	aria-keyshortcuts="Enter Space"
	{...rest}
/>
