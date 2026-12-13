<script lang="ts">
	import { Command as CommandPrimitive } from 'bits-ui';
	import { cn } from '#lib/utils.ts';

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
		'grid cursor-pointer grid-cols-[auto_1fr] items-center gap-x-3 rounded-lg border-l-[3px] border-transparent px-3 py-2.5 text-secondary-foreground outline-none select-none data-[selected]:border-primary data-[selected]:bg-accent data-[selected]:text-accent-foreground data-[disabled]:pointer-events-none data-[disabled]:opacity-50 sm:flex sm:gap-x-3.5',
		class_name,
	)}
	{...rest}
/>
