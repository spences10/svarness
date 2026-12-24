<script lang="ts">
	import { cn } from '#lib/utils.ts';
	import { Dialog as SheetPrimitive } from 'bits-ui';

	let {
		ref = $bindable(null),
		class: class_name,
		...rest
	}: SheetPrimitive.TitleProps = $props();
</script>

<SheetPrimitive.Title
	bind:ref
	data-slot="sheet-title"
	class={cn('text-foreground font-semibold', class_name)}
	{...rest}
/>
