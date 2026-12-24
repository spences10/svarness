<script lang="ts">
	import { cn } from '#lib/utils.ts';
	import { Tabs as TabsPrimitive } from 'bits-ui';

	let {
		ref = $bindable(null),
		class: class_name,
		...rest
	}: TabsPrimitive.ContentProps = $props();
</script>

<TabsPrimitive.Content
	bind:ref
	data-slot="tabs-content"
	class={cn('min-h-0 -outline-offset-2', class_name)}
	{...rest}
/>
