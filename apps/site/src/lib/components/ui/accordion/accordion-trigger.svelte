<script lang="ts">
	import { Accordion as AccordionPrimitive } from 'bits-ui';
	import ChevronDownIcon from '@lucide/svelte/icons/chevron-down';
	import { cn, type WithoutChild } from '#lib/utils.ts';

	let {
		ref = $bindable(null),
		class: class_name,
		level = 3,
		children,
		...rest
	}: WithoutChild<AccordionPrimitive.TriggerProps> & {
		level?: AccordionPrimitive.HeaderProps['level'];
	} = $props();
</script>

<AccordionPrimitive.Header {level} class="flex">
	<AccordionPrimitive.Trigger
		data-slot="accordion-trigger"
		bind:ref
		class={cn(
			'group flex flex-1 items-center justify-between gap-4 rounded-md py-4 text-left text-[1.1875rem] font-semibold transition-colors hover:text-link disabled:pointer-events-none disabled:opacity-50',
			class_name,
		)}
		{...rest}
	>
		{@render children?.()}
		<ChevronDownIcon
			aria-hidden="true"
			class="size-5 shrink-0 text-link transition-transform duration-200 group-aria-expanded:rotate-180"
		/>
	</AccordionPrimitive.Trigger>
</AccordionPrimitive.Header>
