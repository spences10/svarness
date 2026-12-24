<script lang="ts">
	import type { WithElementRef } from '#lib/utils.ts';
	import type { HTMLOptionAttributes } from 'svelte/elements';

	let {
		ref = $bindable(null),
		children,
		...rest
	}: WithElementRef<HTMLOptionAttributes> = $props();
</script>

<option bind:this={ref} data-slot="native-select-option" {...rest}>
	{@render children?.()}
</option>
