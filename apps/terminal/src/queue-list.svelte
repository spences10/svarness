<script lang="ts">
	import type { QueuedItem } from '@svarness/core';
	import type { Theme } from '@svarness/view';
	import { MouseButton } from 'opentui-svelte/core';

	let {
		items,
		theme,
		width,
		onremove,
	}: {
		items: readonly QueuedItem[];
		theme: Theme;
		width: number;
		onremove: (id: number) => void;
	} = $props();

	const when = (item: QueuedItem) =>
		item.kind === 'steer' ? 'next tool step' : 'after the reply';

	// One line per item: when it goes, its first line and its images.
	function line(item: QueuedItem) {
		const images = item.images.length
			? ` [${item.images.length} image${item.images.length === 1 ? '' : 's'}]`
			: '';

		const head = `${when(item)} · `;
		const text = item.text.split('\n')[0] + images;
		const room = Math.max(8, width - head.length - 4);

		return (
			head +
			(text.length > room ? text.slice(0, room - 1) + '…' : text)
		);
	}
</script>

{#if items.length}
	<box flexShrink={0}>
		{#each items as item (item.id)}
			<box flexDirection="row" height={1}>
				<text
					fg={theme.danger}
					selectable={false}
					onMouseDown={(e) => {
						if (e.button === MouseButton.LEFT) onremove(item.id);
					}}
					content="× "
				></text>
				<text
					fg={item.kind === 'steer' ? theme.accent : theme.muted}
					content={line(item)}
				></text>
			</box>
		{/each}
		<text
			fg={theme.muted}
			content="Queued · ↑ edits the newest · × removes"
		></text>
	</box>
{/if}
