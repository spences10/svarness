<script lang="ts">
	import {
		clip_segments,
		token_style,
		type CodeColors,
		type Segment,
	} from '@svarness/presentation';
	import { get_primitives } from './primitives.ts';

	let {
		segments,
		theme,
		gutter,
		gutter_color,
		width,
		wrap,
	}: {
		segments: readonly Segment[];
		theme: CodeColors;
		gutter?: string;
		gutter_color?: string;
		width?: number;
		wrap?: boolean;
	} = $props();

	const { Text, Span, text_width } = get_primitives();

	const shown = $derived.by(() => {
		if (wrap || width === undefined) return segments;
		const room = width - text_width(gutter ?? '');

		return clip_segments(segments, Math.max(4, room), text_width);
	});
</script>

<Text fg={theme.text} pre {wrap}>
	{#if gutter !== undefined}<Span fg={gutter_color ?? theme.muted}>
			{gutter}
		</Span>{/if}{#each shown as segment, i (i)}<Span
			{...token_style(segment.token, theme)}
		>
			{segment.text}
		</Span>{/each}
</Text>
