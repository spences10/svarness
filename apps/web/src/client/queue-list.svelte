<script lang="ts">
	import { queue_when } from '@svarness/view';
	import type { WireQueued } from '../wire/index.ts';

	let {
		items,
		onedit,
		onremove,
	}: {
		items: readonly WireQueued[];
		onedit: (id: number) => void;
		onremove: (id: number) => void;
	} = $props();

	const when = (item: WireQueued) => queue_when(item.kind);
</script>

{#if items.length}
	<ul class="queue" aria-label="Queued messages">
		{#each items as item (item.id)}
			<li class:steer={item.kind === 'steer'}>
				<span class="when">{when(item)}</span>
				<span class="text">{item.text}</span>
				{#if item.images}<span class="when"
						>{item.images} image{item.images === 1 ? '' : 's'}</span
					>{/if}
				<button
					type="button"
					aria-label="Edit queued message"
					onclick={() => onedit(item.id)}>Edit</button
				>
				<button
					type="button"
					aria-label="Remove queued message"
					onclick={() => onremove(item.id)}>×</button
				>
			</li>
		{/each}
	</ul>
{/if}
