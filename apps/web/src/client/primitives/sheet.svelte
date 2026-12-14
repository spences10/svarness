<script lang="ts">
	import { Dialog as SheetPrimitive } from 'bits-ui';
	import type { Snippet } from 'svelte';

	let {
		title,
		onclose,
		children,
	}: { title: string; onclose: () => void; children: Snippet } =
		$props();
</script>

<SheetPrimitive.Root
	open
	onOpenChange={(open) => {
		if (!open) onclose();
	}}
>
	<SheetPrimitive.Overlay data-slot="sheet-overlay" />
	<SheetPrimitive.Content data-slot="sheet-content">
		<header>
			<SheetPrimitive.Title data-slot="sheet-title"
				>{title}</SheetPrimitive.Title
			>
			<SheetPrimitive.Close aria-keyshortcuts="Escape"
				>Close <kbd>Esc</kbd></SheetPrimitive.Close
			>
		</header>
		{@render children()}
	</SheetPrimitive.Content>
</SheetPrimitive.Root>
