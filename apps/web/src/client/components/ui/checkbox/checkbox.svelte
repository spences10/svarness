<script lang="ts">
	import { cn, type WithoutChildrenOrChild } from '#lib/utils.ts';
	import CheckIcon from '@lucide/svelte/icons/check';
	import MinusIcon from '@lucide/svelte/icons/minus';
	import { Checkbox as CheckboxPrimitive } from 'bits-ui';

	let {
		ref = $bindable(null),
		checked = $bindable(false),
		indeterminate = $bindable(false),
		class: class_name,
		...rest
	}: WithoutChildrenOrChild<CheckboxPrimitive.RootProps> = $props();
</script>

<CheckboxPrimitive.Root
	bind:ref
	data-slot="checkbox"
	aria-keyshortcuts="Space"
	class={cn(
		'inline-flex size-4 shrink-0 items-center justify-center rounded-sm border border-solid border-border bg-secondary p-0 text-foreground data-[state=checked]:bg-primary data-[state=checked]:text-background focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50 [&_svg]:block',
		class_name,
	)}
	bind:checked
	bind:indeterminate
	{...rest}
>
	{#snippet children({ checked, indeterminate })}
		<div
			data-slot="checkbox-indicator"
			class="text-current transition-none"
		>
			{#if checked}
				<CheckIcon class="size-3.5" />
			{:else if indeterminate}
				<MinusIcon class="size-3.5" />
			{/if}
		</div>
	{/snippet}
</CheckboxPrimitive.Root>
