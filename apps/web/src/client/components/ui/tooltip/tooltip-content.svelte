<script lang="ts">
	import type { WithoutChildrenOrChild } from '#lib/utils.ts';
	import { cn } from '#lib/utils.ts';
	import { Tooltip as TooltipPrimitive } from 'bits-ui';
	import type { ComponentProps } from 'svelte';
	import TooltipPortal from './tooltip-portal.svelte';

	let {
		ref = $bindable(null),
		class: class_name,
		sideOffset = 0,
		side = 'top',
		children,
		portalProps,
		...rest
	}: TooltipPrimitive.ContentProps & {
		portalProps?: WithoutChildrenOrChild<
			ComponentProps<typeof TooltipPortal>
		>;
	} = $props();
</script>

<TooltipPortal {...portalProps}>
	<TooltipPrimitive.Content
		bind:ref
		data-slot="tooltip-content"
		{sideOffset}
		{side}
		class={cn(
			'z-50 w-fit max-w-[min(32rem,90vw)] rounded-md bg-foreground px-2.5 py-1 text-[0.8rem] text-background wrap-anywhere [corner-shape:squircle]',
			class_name,
		)}
		{...rest}
	>
		{@render children?.()}
	</TooltipPrimitive.Content>
</TooltipPortal>
