<script lang="ts">
	import { cn, type WithElementRef } from '#lib/utils.ts';
	import ChevronDownIcon from '@lucide/svelte/icons/chevron-down';
	import type { HTMLSelectAttributes } from 'svelte/elements';

	let {
		ref = $bindable(null),
		value = $bindable(),
		class: class_name,
		children,
		...rest
	}: WithElementRef<HTMLSelectAttributes> = $props();
</script>

<span
	class="relative w-fit min-w-0 max-w-full has-[select:disabled]:opacity-50"
	data-slot="native-select-wrapper"
>
	<select
		bind:value
		bind:this={ref}
		data-slot="native-select"
		class={cn(
			'w-full min-w-0 appearance-none rounded-md border border-solid border-input bg-secondary py-1 ps-2.5 pe-7 text-foreground focus-visible:outline-2 focus-visible:outline-ring disabled:cursor-not-allowed',
			class_name,
		)}
		{...rest}
	>
		{@render children?.()}
	</select>
	<ChevronDownIcon
		class="text-muted-foreground pointer-events-none absolute inset-e-2 top-1/2 size-4 -translate-y-1/2 opacity-50 select-none"
		aria-hidden="true"
		data-slot="native-select-icon"
	/>
</span>
