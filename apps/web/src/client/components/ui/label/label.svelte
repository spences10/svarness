<script lang="ts">
	import { cn } from '#lib/utils.ts';
	import { Label as LabelPrimitive } from 'bits-ui';

	let {
		ref = $bindable(null),
		class: class_name,
		...rest
	}: LabelPrimitive.RootProps = $props();
</script>

<LabelPrimitive.Root
	bind:ref
	data-slot="label"
	class={cn(
		'inline-flex min-w-0 items-center gap-2 select-none',
		class_name,
	)}
	{...rest}
/>
