<script lang="ts">
	import {
		chart_bars,
		type DirectiveArgs,
	} from '@svarness/directives';
	import type { MarkdownNode } from '@svarness/markdown';
	import {
		chart_rows,
		type ThemeColors,
	} from '@svarness/presentation';
	import ChartPlot from '../chart-plot.svelte';

	let {
		node,
		args,
		theme,
		streaming = false,
	}: {
		node: MarkdownNode;
		args: DirectiveArgs;
		theme: ThemeColors;
		streaming?: boolean;
	} = $props();

	const { bars, skipped } = $derived(
		chart_bars(chart_rows(node), streaming && !node.closed),
	);

	const note = $derived.by(() => {
		if (skipped)
			return `${skipped} ${skipped === 1 ? 'row' : 'rows'} skipped (not a number)`;

		return bars.length ? undefined : 'No data yet';
	});
</script>

<ChartPlot
	{bars}
	{theme}
	title={String(args.title ?? '')}
	spark={args.type === 'sparkline'}
	{note}
/>
