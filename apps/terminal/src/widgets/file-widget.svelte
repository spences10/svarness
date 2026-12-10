<script lang="ts">
	import type { WidgetValue } from '@svarness/core';
	import {
		code_lines,
		path_language,
		type Theme,
	} from '@svarness/view';
	import CodeRow from '../transcript/code-row.svelte';

	let {
		value,
		theme,
		width,
	}: { value: WidgetValue; theme: Theme; width: number } = $props();

	const shown = 40;

	const data = $derived(
		value.data as
			| { path?: string; lines?: number; text?: string }
			| undefined,
	);

	// Highlighted as one text so a block comment colours across its lines.
	const lines = $derived(
		code_lines(
			(data?.text ?? '').replaceAll('\t', '  '),
			path_language(data?.path ?? ''),
		),
	);

	const gutter = $derived(String(lines.length).length);

	const title = $derived(
		`${data?.path} · ${data?.lines} ${data?.lines === 1 ? 'line' : 'lines'}`,
	);
</script>

{#if data}
	<CodeRow
		segments={[{ text: title }]}
		{theme}
		{width}
		fg={theme.muted}
	/>
	{#each lines.slice(0, shown) as line, i (i)}
		<CodeRow
			segments={line}
			{theme}
			{width}
			gutter={String(i + 1).padStart(gutter) + ' │ '}
		/>
	{/each}
	{#if (data.lines ?? 0) > shown}
		<text fg={theme.muted}
			>… {(data.lines ?? 0) - shown} more lines</text
		>
	{/if}
{:else}
	<text fg={theme.muted}>{value.text || 'Reading…'}</text>
{/if}
