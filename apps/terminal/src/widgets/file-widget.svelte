<script lang="ts">
	import type { WidgetValue } from '@svarness/core';
	import type { Theme } from '@svarness/view';

	let { value, theme }: { value: WidgetValue; theme: Theme } =
		$props();

	const shown = 40;

	const data = $derived(
		value.data as
			| { path?: string; lines?: number; text?: string }
			| undefined,
	);

	const lines = $derived((data?.text ?? '').split('\n'));
	const width = $derived(String(lines.length).length);
</script>

{#if data}
	<text fg={theme.muted}
		>{data.path} · {data.lines}
		{data.lines === 1 ? 'line' : 'lines'}</text
	>
	{#each lines.slice(0, shown) as line, i (i)}
		<text fg={theme.text}
			><span fg={theme.muted}
				>{String(i + 1).padStart(width) + ' │ '}</span
			><span>{line.replaceAll('\t', '  ')}</span></text
		>
	{/each}
	{#if (data.lines ?? 0) > shown}
		<text fg={theme.muted}
			>… {(data.lines ?? 0) - shown} more lines</text
		>
	{/if}
{:else}
	<text fg={theme.muted}>{value.text || 'Reading…'}</text>
{/if}
