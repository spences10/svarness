<script lang="ts">
	import { cn } from '#lib/utils.ts';
	import SearchIcon from '@lucide/svelte/icons/search';
	import { Command as CommandPrimitive, Dialog } from 'bits-ui';

	let {
		ref = $bindable(null),
		value = $bindable(''),
		class: class_name,
		...rest
	}: CommandPrimitive.InputProps = $props();
</script>

<div
	data-slot="command-input-wrapper"
	class="flex items-center gap-2 border-b border-input p-3 sm:gap-3.5 sm:px-5 sm:py-3.5"
>
	<SearchIcon class="size-5 shrink-0 text-link" aria-hidden="true" />
	<CommandPrimitive.Input
		bind:value
		bind:ref
		data-slot="command-input"
		class={cn(
			'h-9 min-w-0 flex-1 bg-transparent text-foreground text-base outline-none placeholder:text-muted-foreground disabled:opacity-50',
			class_name,
		)}
		{...rest}
	/>
	<Dialog.Close
		aria-label="Close command palette"
		aria-keyshortcuts="Escape Enter Space"
		class="rounded-md border border-input bg-card px-2 py-1 text-[0.8125rem] text-foreground hover:border-link"
	>
		Esc
	</Dialog.Close>
</div>
