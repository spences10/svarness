<script lang="ts">
	import type { WithoutChildrenOrChild } from '#lib/utils.ts';
	import { Dialog, type Command as CommandPrimitive } from 'bits-ui';
	import type { Snippet } from 'svelte';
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
			class="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm"
		/>
		<Dialog.Content
			data-slot="dialog-content"
			class="fixed top-1/2 left-1/2 z-50 w-[94vw] max-w-160 -translate-1/2 overflow-hidden rounded-2xl border border-input bg-background text-foreground shadow-2xl outline-none"
		>
			<Dialog.Title class="sr-only">{title}</Dialog.Title>
			<Dialog.Description class="sr-only">
				{description}
			</Dialog.Description>
			<Command {...rest} {children} />
		</Dialog.Content>
	</Dialog.Portal>
</Dialog.Root>
