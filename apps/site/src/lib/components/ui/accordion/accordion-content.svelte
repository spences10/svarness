<script lang="ts">
	import { Accordion as AccordionPrimitive } from 'bits-ui';
	import { cn, type WithoutChild } from '#lib/utils.ts';

	let {
		ref = $bindable(null),
		class: class_name,
		children,
		...rest
	}: WithoutChild<AccordionPrimitive.ContentProps> = $props();
</script>

<AccordionPrimitive.Content
	bind:ref
	data-slot="accordion-content"
	class="overflow-hidden data-[state=open]:animate-accordion-down data-[state=closed]:animate-accordion-up"
	{...rest}
>
	<div
		class={cn(
			'max-w-measure pb-5 text-[1.0625rem] text-secondary-foreground',
			class_name,
		)}
	>
		{@render children?.()}
	</div>
</AccordionPrimitive.Content>
