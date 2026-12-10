<script lang="ts">
	import type { UsageSummary } from '../../wire/index.ts';
	import { bar_widths, seconds } from '@svarness/view';

	let { tools }: { tools: UsageSummary['tools'] } = $props();

	// Total time a tool ran: calls times the average.
	const times = $derived(tools.map((t) => t.calls * t.avg_ms));
	const fractions = $derived(bar_widths(times));
	const row = 26;

	const label_width = $derived(
		Math.min(
			200,
			Math.max(60, ...tools.map((t) => t.name.length * 7.5 + 8)),
		),
	);
</script>

{#if tools.length}
	<svg
		class="bars"
		viewBox="0 0 {label_width + 340} {tools.length * row}"
		role="img"
		aria-label="Time spent per tool"
	>
		{#each tools as tool, i (tool.name)}
			<text
				x={label_width - 6}
				y={i * row + 17}
				text-anchor="end"
				class="svg-muted">{tool.name}</text
			>
			<rect
				x={label_width}
				y={i * row + 4}
				width={Math.max(1, fractions[i] * 240)}
				height={row - 8}
				rx="2"
				fill={tool.errors ? 'var(--warning)' : 'var(--accent)'}
			/>
			<text
				x={label_width + fractions[i] * 240 + 6}
				y={i * row + 17}
				class="svg-text">{seconds(times[i])} · {tool.calls}×</text
			>
		{/each}
	</svg>
{:else}
	<p class="muted">No tool calls yet.</p>
{/if}
