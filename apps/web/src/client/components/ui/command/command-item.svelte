<script lang="ts">
	import { cn } from '#lib/utils.ts';
	import { Command as CommandPrimitive } from 'bits-ui';

	let {
		ref = $bindable(null),
		class: class_name,
		...rest
	}: CommandPrimitive.ItemProps = $props();
</script>

<CommandPrimitive.Item
	bind:ref
	data-slot="command-item"
	class={cn(
		'flex cursor-pointer items-center gap-x-3 rounded-lg border-l-[3px] border-transparent px-3 py-2.5 text-muted-foreground outline-none select-none data-selected:border-primary data-selected:bg-secondary data-selected:text-primary data-disabled:pointer-events-none data-disabled:opacity-50',
		class_name,
	)}
	{...rest}
/>
