<script lang="ts">
	import { chart_bars, type DirectiveArgs } from '@sth/directives';
	import type { MarkdownNode } from '@sth/markdown';
	import { chart_rows } from '../directive-data';
	import { bar_widths, sparkline_points } from '../format';

	let {
		node,
		args,
		streaming = false,
	}: {
		node: MarkdownNode;
		args: DirectiveArgs;
		streaming?: boolean;
	} = $props();

	// Rows are read again whenever the body grows, so the chart grows with it.
	const data = $derived(
		chart_bars(chart_rows(node), streaming && !node.closed),
	);
	const title = $derived(args.title ? String(args.title) : '');
	const values = $derived(data.bars.map((b) => b.value));
	const fractions = $derived(bar_widths(values));
	const row = 22;
	const label_width = $derived(
		Math.min(
			220,
			Math.max(40, ...data.bars.map((b) => b.label.length * 7.5 + 8)),
		),
	);
</script>

<figure class="chart">
	{#if title}<figcaption><strong>{title}</strong></figcaption>{/if}
	{#if args.type === 'sparkline'}
		<svg
			class="sparkline"
			viewBox="0 0 200 40"
			role="img"
			aria-label={title || 'Sparkline'}
		>
			<polyline
				points={sparkline_points(values, 200, 36)}
				fill="none"
				stroke="var(--accent)"
				stroke-width="2"
				stroke-linejoin="round"
				transform="translate(0 2)"
			/>
		</svg>
		{#if values.length}<span class="muted"
				>{Math.min(...values)}–{Math.max(...values)}</span
			>{/if}
	{:else if data.bars.length}
		<svg
			class="bars"
			viewBox="0 0 {label_width + 260} {data.bars.length * row}"
			role="img"
			aria-label={title || 'Bar chart'}
		>
			{#each data.bars as bar, i (i)}
				<text
					x={label_width - 6}
					y={i * row + 15}
					text-anchor="end"
					class="svg-muted">{bar.label}</text
				>
				<rect
					x={label_width}
					y={i * row + 3}
					width={Math.max(1, fractions[i] * 200)}
					height={row - 7}
					rx="2"
					fill="var(--accent)"
				/>
				<text
					x={label_width + fractions[i] * 200 + 6}
					y={i * row + 15}
					class="svg-text">{bar.value}</text
				>
			{/each}
		</svg>
	{/if}
	{#if !data.bars.length && !data.skipped}<p class="muted">
			No data yet
		</p>{/if}
	{#if data.skipped}<p class="muted">
			{data.skipped}
			{data.skipped === 1 ? 'row' : 'rows'} skipped (not a number)
		</p>{/if}
</figure>
