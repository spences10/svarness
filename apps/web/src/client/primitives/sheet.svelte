<script lang="ts">
	import Button from '#lib/components/ui/button/button.svelte';
	import Kbd from '#lib/components/ui/kbd/kbd.svelte';
	import * as Sheet from '#lib/components/ui/sheet/index.ts';
	import type { Snippet } from 'svelte';

	let {
		title,
		onclose,
		children,
	}: { title: string; onclose: () => void; children: Snippet } =
		$props();
</script>

<Sheet.Root
	open
	onOpenChange={(open) => {
		if (!open) onclose();
	}}
>
	<Sheet.Content>
		<Sheet.Header>
			<Sheet.Title>{title}</Sheet.Title>
			<Sheet.Close>
				{#snippet child({ props })}
					<Button {...props} aria-keyshortcuts="Escape Enter Space">
						Close <Kbd>Esc</Kbd>
					</Button>
				{/snippet}
			</Sheet.Close>
		</Sheet.Header>
		{@render children()}
	</Sheet.Content>
</Sheet.Root>
