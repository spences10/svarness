<script lang="ts">
	import type { QueueKind } from '@svarness/core';
	import {
		queue_hint,
		queue_when,
		type ThemeColors,
	} from '@svarness/view';
	import { get_primitives } from './primitives.ts';

	type Item = {
		id: number;
		text: string;
		kind: QueueKind;
		// How many images ride along.
		images: number;
	};

	let {
		items,
		theme,
		width,
		edit_key = '↑',
		onedit,
		onremove,
	}: {
		items: readonly Item[];
		theme: ThemeColors;
		// Cells to cut a line to; the page lets the line wrap.
		width?: number;
		// The key that also edits the last item; '' where the app has none.
		edit_key?: string;
		// Takes the item back into the composer when it is empty.
		onedit: (id: number) => void;
		onremove: (id: number) => void;
	} = $props();

	const { Box, Text } = get_primitives();

	// One line per item: when it goes, its first line and its images.
	function line(item: Item) {
		const images = item.images
			? ` [${item.images} image${item.images === 1 ? '' : 's'}]`
			: '';

		const head = `${queue_when(item.kind)} · `;
		const text = item.text.split('\n')[0] + images;

		if (width === undefined) return head + text;

		const room = Math.max(8, width - head.length - 4);

		return (
			head +
			(text.length > room ? text.slice(0, room - 1) + '…' : text)
		);
	}
</script>

{#if items.length}
	<Box flexShrink={0}>
		{#each items as item (item.id)}
			<Box flexDirection="row" flexShrink={0}>
				<Text
					fg={theme.danger}
					onclick={() => onremove(item.id)}
					pre
					content="× "
				/>
				<Text
					fg={item.kind === 'steer' ? theme.accent : theme.muted}
					onclick={() => onedit(item.id)}
					content={line(item)}
				/>
			</Box>
		{/each}
		<Text fg={theme.muted} content={queue_hint(edit_key)} />
	</Box>
{/if}
