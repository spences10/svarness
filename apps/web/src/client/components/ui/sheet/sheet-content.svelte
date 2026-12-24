<script lang="ts">
	import { cn, type WithoutChildrenOrChild } from '#lib/utils.ts';
	import { Dialog as SheetPrimitive } from 'bits-ui';
	import type { ComponentProps, Snippet } from 'svelte';
	import SheetOverlay from './sheet-overlay.svelte';
	import SheetPortal from './sheet-portal.svelte';

	let {
		ref = $bindable(null),
		class: class_name,
		portalProps,
		children,
		...rest
	}: WithoutChildrenOrChild<SheetPrimitive.ContentProps> & {
		portalProps?: WithoutChildrenOrChild<
			ComponentProps<typeof SheetPortal>
		>;
		children: Snippet;
	} = $props();
</script>

<SheetPortal {...portalProps}>
	<SheetOverlay />
	<SheetPrimitive.Content
		bind:ref
		data-slot="sheet-content"
		class={cn(
			'fixed inset-y-0 inset-e-0 z-30 w-[min(40rem,90vw)] overflow-auto border-s border-border bg-background px-5 pb-6 wrap-anywhere',
			class_name,
		)}
		{...rest}
	>
		{@render children?.()}
	</SheetPrimitive.Content>
</SheetPortal>
