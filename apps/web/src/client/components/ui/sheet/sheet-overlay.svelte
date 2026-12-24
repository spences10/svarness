<script lang="ts">
	import { cn } from '#lib/utils.ts';
	import { Dialog as SheetPrimitive } from 'bits-ui';

	let {
		ref = $bindable(null),
		class: class_name,
		...rest
	}: SheetPrimitive.OverlayProps = $props();
</script>

<SheetPrimitive.Overlay
	bind:ref
	data-slot="sheet-overlay"
	class={cn('fixed inset-0 z-20 bg-black/40', class_name)}
	{...rest}
/>
