<script lang="ts">
	import { Command as CommandPrimitive } from 'bits-ui';
	import { cn } from '#lib/utils.ts';

	let {
		value = $bindable(''),
		ref = $bindable(null),
		class: class_name,
		...rest
	}: CommandPrimitive.RootProps = $props();
</script>

<CommandPrimitive.Root
	bind:value
	bind:ref
	data-slot="command"
	class={cn(
		'flex h-[min(33rem,80dvh)] w-full flex-col overflow-hidden bg-popover text-popover-foreground',
		class_name,
	)}
	{...rest}
/>
