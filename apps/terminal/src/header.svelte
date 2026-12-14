<script lang="ts">
	import { clip_label } from '@svarness/app/status';
	import { string_width } from '@svarness/app/string-width';
	import { brand_text, type Theme } from '@svarness/presentation';
	import { use_dimensions } from './dimensions.ts';

	let { theme, label }: { theme: Theme; label: string } = $props();

	const dimensions = use_dimensions();

	// Columns left once the brand, padding and a gap are taken.
	const room = $derived(
		dimensions.width - string_width(brand_text) - 5,
	);
</script>

<box
	flexDirection="row"
	height={1}
	flexShrink={0}
	justifyContent="space-between"
>
	<text><b fg={theme.accent}>{brand_text}</b></text>
	<text fg={theme.muted} content={clip_label(label, room)}></text>
</box>
