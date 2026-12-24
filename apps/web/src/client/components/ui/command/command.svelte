<script lang="ts">
	import { cn } from '#lib/utils.ts';
	import { Command as CommandPrimitive } from 'bits-ui';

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
		'flex h-[min(32rem,80dvh)] w-full flex-col overflow-hidden bg-background text-foreground',
		class_name,
	)}
	{...rest}
/>
