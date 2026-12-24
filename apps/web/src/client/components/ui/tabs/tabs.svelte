<script lang="ts">
	import { cn } from '#lib/utils.ts';
	import { Tabs as TabsPrimitive } from 'bits-ui';

	let {
		ref = $bindable(null),
		value = $bindable(''),
		class: class_name,
		...rest
	}: TabsPrimitive.RootProps = $props();
</script>

<TabsPrimitive.Root
	bind:ref
	bind:value
	data-slot="tabs"
	class={cn('min-w-0', class_name)}
	{...rest}
/>
