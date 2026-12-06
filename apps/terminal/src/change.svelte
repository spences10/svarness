<script lang="ts">
	import type { FileChange } from '@svarness/core';
	import { diff_lines, line_color } from '@svarness/view/diff';
	import {
		diff_rows,
		path_language,
		type Theme,
	} from '@svarness/view';
	import CodeRow from './code-row.svelte';
	import { use_dimensions } from './dimensions';

	let {
		change,
		theme,
		max_lines = 12,
	}: {
		change: FileChange;
		theme: Theme;
		max_lines?: number;
	} = $props();

	let lines = $derived(diff_lines(change.before ?? '', change.after));

	let added = $derived(
		lines.filter((l) => l.startsWith('+ ')).length,
	);

	let removed = $derived(
		lines.filter((l) => l.startsWith('- ')).length,
	);

	const dimensions = use_dimensions();

	// Room for the diff text: terminal, app padding, scrollbar, left border and padding.
	let room = $derived(Math.max(10, dimensions.width - 9));

	let shown = $derived(
		diff_rows(lines.slice(0, max_lines), path_language(change.path)),
	);

	let label = $derived(
		{
			pending: 'Awaiting review',
			applying: 'Writing',
			applied: change.before === null ? 'Created' : 'Edited',
			declined: 'Declined',
			stale: 'Changed on disk, not written',
			failed: 'Failed',
			reverted: 'Reverted',
		}[change.status],
	);

	let color = $derived.by(() => {
		const { status } = change;

		if (status === 'applied') return theme.success;

		if (status === 'pending' || status === 'applying')
			return theme.warning;

		if (status === 'declined' || status === 'reverted')
			return theme.muted;

		return theme.danger;
	});
</script>

<box
	marginTop={1}
	border={['left']}
	borderColor={color}
	paddingX={1}
	flexShrink={0}
	backgroundColor={theme.surface}
>
	<text fg={color}
		><b>{label}</b>
		<span
			fg={change.status === 'reverted' ? theme.muted : theme.text}
			strikethrough={change.status === 'reverted'}>{change.path}</span
		>
		{#if !change.omitted && change.status !== 'reverted'}<span
				fg={theme.success}>+{added}</span
			>
			<span fg={theme.danger}>−{removed}</span>{/if}</text
	>
	{#if change.error}<text fg={theme.danger} content={change.error}
		></text>{/if}
	{#if change.omitted}<text fg={theme.muted}>diff not saved</text>
	{:else if change.status !== 'declined' && change.status !== 'reverted'}
		{#each shown as row, i (i)}
			<CodeRow
				segments={row.segments}
				{theme}
				width={room}
				gutter={row.marker}
				gutter_color={line_color(row.marker || lines[i], theme)}
				fg={line_color(row.marker || lines[i], theme)}
			/>
		{/each}
		{#if lines.length > shown.length}<text fg={theme.muted}
				>… {lines.length - shown.length} more lines</text
			>{/if}
	{/if}
</box>
