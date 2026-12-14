<script lang="ts">
	import type { ObservabilityDay } from '@svarness/core';
	import { bar_widths, money } from '@svarness/view';

	let {
		days,
		field,
		label,
	}: {
		days: readonly ObservabilityDay[];
		field: 'cost_usd' | 'turns';
		label: string;
	} = $props();

	const values = $derived(days.map((d) => d[field]));
	const heights = $derived(bar_widths(values));
	const dense = $derived(days.length > 8);
	const peak = $derived(heights.indexOf(1));

	const shown = (value: number) =>
		field === 'cost_usd' ? money(value) : String(value);
</script>

<div
	class={['day-bars', { dense, turns: field === 'turns' }]}
	role="group"
	aria-label={label}
>
	{#each days as d, i (d.day)}
		{@const title = `${d.day}: ${shown(values[i])}`}
		<div role="img" aria-label={title} {title}>
			<span style:height="{heights[i] * 100}%"></span>
			{#if !dense || i === peak}
				<small>{shown(values[i])}</small>
			{/if}
			{#if !dense || i === 0 || i === days.length - 1 || (i % 7 === 0 && i < days.length - 4)}
				<time datetime={d.day}>{d.day.slice(5)}</time>
			{/if}
		</div>
	{:else}
		No daily activity.
	{/each}
</div>
