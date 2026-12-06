<script lang="ts">
	import type { WidgetValue } from '@svarness/core';
	import { git_tone, type Theme } from '@svarness/view';

	let { value, theme }: { value: WidgetValue; theme: Theme } =
		$props();

	const shown = 20;

	const data = $derived(
		value.data as
			| {
					branch?: string;
					entries?: { status: string; path: string }[];
			  }
			| undefined,
	);

	const entries = $derived(data?.entries ?? []);
	const color = (status: string) => theme[git_tone(status)];
</script>

{#if data}
	<text fg={theme.text}
		><span fg={theme.muted}>branch</span>
		{data.branch}{entries.length ? '' : ' · clean'}</text
	>
	{#each entries.slice(0, shown) as entry, i (i)}
		<text fg={theme.text}
			><span fg={color(entry.status)}>{entry.status.padEnd(2)}</span>
			{entry.path}</text
		>
	{/each}
	{#if entries.length > shown}
		<text fg={theme.muted}>… {entries.length - shown} more</text>
	{/if}
{:else}
	<text fg={theme.muted}>{value.text || 'Reading…'}</text>
{/if}
