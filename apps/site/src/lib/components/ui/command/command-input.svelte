<script lang="ts">
	import { Command as CommandPrimitive, Dialog } from 'bits-ui';
	import SearchIcon from '@lucide/svelte/icons/search';
	import { cn } from '#lib/utils.ts';

	let {
		ref = $bindable(null),
		value = $bindable(''),
		class: class_name,
		...rest
	}: CommandPrimitive.InputProps = $props();
</script>

<div
	data-slot="command-input-wrapper"
	class="flex items-center gap-2 border-b p-3 sm:gap-3.5 sm:px-5 sm:py-3.5"
>
	<SearchIcon class="size-5 shrink-0 text-link" aria-hidden="true" />
	<CommandPrimitive.Input
		bind:value
		bind:ref
		data-slot="command-input"
		class={cn(
			'h-9 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-secondary-foreground disabled:opacity-50',
			class_name,
		)}
		{...rest}
	/>
	<Dialog.Close
		aria-label="Close command palette"
		class="rounded-md border bg-card px-2 py-1 font-mono text-[0.8125rem] hover:border-link"
	>
		Esc
	</Dialog.Close>
</div>
