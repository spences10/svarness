<script lang="ts">
	import { cn } from '#lib/utils.ts';
	import { Tabs as TabsPrimitive } from 'bits-ui';

	let {
		ref = $bindable(null),
		class: class_name,
		...rest
	}: TabsPrimitive.ListProps = $props();
</script>

<TabsPrimitive.List
	bind:ref
	data-slot="tabs-list"
	class={cn(
		'mb-4 grid w-fit max-w-full auto-cols-fr grid-flow-col gap-(--gap) overflow-x-auto rounded-lg bg-secondary p-1 [--gap:0.25rem] max-sm:w-full max-sm:[--gap:0.125rem]',
		class_name,
	)}
	{...rest}
/>
