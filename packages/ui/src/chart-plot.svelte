<script lang="ts">
	import type { Bar } from '@svarness/directives';
	import {
		bar,
		sparkline,
		type ThemeColors,
	} from '@svarness/presentation';
	import { bar_cells, bar_label } from './bar-labels.ts';
	import { get_primitives } from './primitives.ts';

	let {
		bars,
		theme,
		title,
		spark,
		max_label_width = Infinity,
		note,
	}: {
		bars: Bar[];
		theme: ThemeColors;
		title: string;
		spark: boolean;
		max_label_width?: number;
		// Directives keep the plot line while streaming, with a note below it.
		note?: string;
	} = $props();

	const { Box, Text, Span, text_width } = get_primitives();
	const label = bar_label();
	const values = $derived(bars.map((b) => b.value));
	const high = $derived(Math.max(0, ...values));

	const width = $derived(
		Math.min(
			max_label_width,
			Math.max(0, ...bars.map((b) => text_width(b.label))),
		),
	);
</script>

<Box flexShrink={0}>
	{#if title}<Text fg={theme.text} bold content={title} />{/if}
	{#if spark}
		<Text fg={theme.accent} pre
			>{sparkline(values)}<Span fg={theme.muted}
				>{values.length
					? ` ${Math.min(...values)}–${Math.max(...values)}`
					: ''}</Span
			></Text
		>
	{:else if bars.length || note}
		<Text fg={theme.text} pre
			>{#each bars as b, i (i)}<Span fg={theme.muted}
					>{label(b.label, width + 1)}</Span
				><Span fg={theme.accent}
					>{bar(high > 0 ? b.value / high : 0, bar_cells)}</Span
				>{' ' + b.value}{i + 1 < bars.length ? '\n' : ''}{/each}</Text
		>
	{:else}
		<Text fg={theme.muted} content="No data" />
	{/if}
	{#if note}<Text fg={theme.muted} content={note} />{/if}
</Box>
