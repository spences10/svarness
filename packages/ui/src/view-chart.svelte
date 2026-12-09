<script lang="ts">
	import { bar, sparkline } from '@svarness/view';
	import { get_primitives } from './primitives.ts';
	import { text_of, view_rows, view_theme } from './views.ts';

	let {
		title,
		type,
		rows,
	}: { title?: unknown; type?: unknown; rows?: unknown } = $props();

	const { Box, Text, Span, text_width } = get_primitives();
	const theme = view_theme();

	const bars = $derived(view_rows(rows));

	const width = $derived(
		Math.min(
			40,
			Math.max(0, ...bars.map((b) => text_width(b.label))),
		),
	);

	const high = $derived(Math.max(0, ...bars.map((b) => b.value)));
	const values = $derived(bars.map((b) => b.value));
</script>

<Box flexShrink={0}>
	{#if text_of(title)}<Text
			fg={theme().text}
			bold
			content={text_of(title)}
		/>{/if}
	{#if type === 'sparkline'}
		<Text fg={theme().accent} pre
			>{sparkline(values)}<Span fg={theme().muted}
				>{values.length
					? ` ${Math.min(...values)}–${Math.max(...values)}`
					: ''}</Span
			></Text
		>
	{:else if bars.length}
		<Text fg={theme().text} pre
			>{#each bars as b, i (i)}<Span fg={theme().muted}
					>{b.label +
						' '.repeat(Math.max(0, width - text_width(b.label))) +
						' '}</Span
				><Span fg={theme().accent}
					>{bar(high > 0 ? b.value / high : 0, 20)}</Span
				>{' ' + b.value}{i + 1 < bars.length ? '\n' : ''}{/each}</Text
		>
	{:else}
		<Text fg={theme().muted} content="No data" />
	{/if}
</Box>
