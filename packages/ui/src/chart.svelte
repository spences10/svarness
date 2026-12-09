<script lang="ts">
	import {
		chart_bars,
		type DirectiveArgs,
	} from '@svarness/directives';
	import type { MarkdownNode } from '@svarness/markdown';
	import {
		bar,
		chart_rows,
		sparkline,
		type ThemeColors,
	} from '@svarness/view';
	import { get_primitives } from './primitives.ts';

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

	const { Box, Text, Span, text_width } = get_primitives();

	// Rows are read again whenever the body grows, so the chart grows with it.
	const data = $derived(
		chart_bars(chart_rows(node), streaming && !node.closed),
	);

	const width = $derived(
		Math.max(0, ...data.bars.map((b) => text_width(b.label))),
	);

	const high = $derived(
		Math.max(0, ...data.bars.map((b) => b.value)),
	);

	const title = $derived(args.title ? String(args.title) : '');
	const values = $derived(data.bars.map((b) => b.value));
</script>

<Box flexShrink={0}>
	{#if title}<Text fg={theme.text} bold content={title} />{/if}
	{#if args.type === 'sparkline'}
		<Text fg={theme.accent} pre
			>{sparkline(values)}<Span fg={theme.muted}
				>{values.length
					? ` ${Math.min(...values)}–${Math.max(...values)}`
					: ''}</Span
			></Text
		>
	{:else}
		<Text fg={theme.text} pre
			>{#each data.bars as b, i (i)}<Span fg={theme.muted}
					>{b.label +
						' '.repeat(width - text_width(b.label)) +
						' '}</Span
				><Span fg={theme.accent}
					>{bar(high > 0 ? b.value / high : 0, 20)}</Span
				>{' ' + b.value}{i + 1 < data.bars.length
					? '\n'
					: ''}{/each}</Text
		>
	{/if}
	{#if !data.bars.length && !data.skipped}<Text
			fg={theme.muted}
			content="No data yet"
		/>{/if}
	{#if data.skipped}<Text
			fg={theme.muted}
			content="{data.skipped} {data.skipped === 1
				? 'row'
				: 'rows'} skipped (not a number)"
		/>{/if}
</Box>
