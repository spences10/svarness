<script lang="ts">
	import { Dialog, type Command as CommandPrimitive } from 'bits-ui';
	import type { Snippet } from 'svelte';
	import type { WithoutChildrenOrChild } from '#lib/utils.ts';
	import Command from './command.svelte';

	let {
		open = $bindable(false),
		title,
		description,
		children,
		...rest
	}: WithoutChildrenOrChild<CommandPrimitive.RootProps> & {
		open?: boolean;
		title: string;
		description: string;
		children: Snippet;
	} = $props();
</script>

<Dialog.Root bind:open>
	<Dialog.Portal>
		<Dialog.Overlay
			class="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm duration-150 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=closed]:animate-out data-[state=closed]:fade-out-0"
		/>
		<Dialog.Content
			data-slot="dialog-content"
			class="fixed top-1/2 left-1/2 z-50 w-[94vw] max-w-[40rem] -translate-1/2 overflow-hidden rounded-2xl border border-input bg-popover text-popover-foreground shadow-2xl outline-none duration-150 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95"
		>
			<Dialog.Title class="sr-only">{title}</Dialog.Title>
			<Dialog.Description class="sr-only">
				{description}
			</Dialog.Description>
			<Command {...rest} {children} />
		</Dialog.Content>
	</Dialog.Portal>
</Dialog.Root>
