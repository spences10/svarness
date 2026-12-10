<script lang="ts">
	import { string_width } from '@svarness/app/string-width';
	import {
		clip_segments,
		token_color,
		type Segment,
		type Theme,
	} from '@svarness/view';

	let {
		segments,
		theme,
		width,
		gutter = '',
		gutter_color = theme.muted,
		fg = theme.text,
	}: {
		segments: readonly Segment[];
		theme: Theme;
		// Columns for the whole row; longer code ends in an ellipsis instead of wrapping.
		width: number;
		gutter?: string;
		gutter_color?: string;
		fg?: string;
	} = $props();

	let clipped = $derived(
		clip_segments(
			segments,
			Math.max(4, width - string_width(gutter)),
			(s) => string_width(s),
		),
	);
</script>

<text {fg} wrapMode="none" whiteSpace="pre"
	><span fg={gutter_color}>{gutter}</span
	>{#each clipped as segment, i (i)}<span
			fg={token_color(segment.token, theme)}>{segment.text}</span
		>{/each}</text
>
