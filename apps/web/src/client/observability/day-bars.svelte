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
	const slot = 22;
	const chart_height = 60;

	const shown = (value: number) =>
		field === 'cost_usd' ? money(value) : String(value);
</script>

<svg
	class="day-bars"
	style:width="{Math.max(6, days.length) * 26}px"
	viewBox="0 0 {Math.max(1, days.length) * slot} {chart_height + 16}"
	role="img"
	aria-label={label}
>
	{#each days as d, i (d.day)}
		<rect
			x={i * slot + 3}
			y={chart_height - heights[i] * chart_height}
			width={slot - 6}
			height={Math.max(1, heights[i] * chart_height)}
			rx="2"
			fill="var(--accent)"
		>
			<title>{d.day}: {shown(values[i])}</title>
		</rect>
	{/each}
	{#if days.length}
		<text x="0" y={chart_height + 12} class="svg-muted"
			>{days[0].day.slice(5)}</text
		>
		{#if days.length > 1}
			<text
				x={days.length * slot}
				y={chart_height + 12}
				text-anchor="end"
				class="svg-muted">{days[days.length - 1].day.slice(5)}</text
			>
		{/if}
	{/if}
</svg>
