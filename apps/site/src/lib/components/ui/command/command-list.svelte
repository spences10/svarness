<script lang="ts">
	import { Command as CommandPrimitive } from 'bits-ui';
	import { cn, type WithoutChild } from '#lib/utils.ts';

	let {
		ref = $bindable(null),
		class: class_name,
		children,
		...rest
	}: WithoutChild<CommandPrimitive.ListProps> = $props();
</script>

<CommandPrimitive.List
	bind:ref
	data-slot="command-list"
	class={cn(
		'min-h-0 flex-1 scroll-py-2 overflow-x-hidden overflow-y-auto overscroll-contain p-2 outline-none [scrollbar-width:thin]',
		class_name,
	)}
	{...rest}
>
	<CommandPrimitive.Viewport>
		{@render children?.()}
	</CommandPrimitive.Viewport>
</CommandPrimitive.List>
