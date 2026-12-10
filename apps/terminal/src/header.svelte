<script lang="ts">
	import { clip_label } from '@svarness/app/status';
	import { string_width } from '@svarness/app/string-width';
	import { brand_text, type Theme } from '@svarness/view';
	import { use_dimensions } from './dimensions.ts';

	let {
		theme,
		check,
		label,
	}: {
		theme: Theme;
		check?: string;
		label: string;
	} = $props();

	const dimensions = use_dimensions();

	const check_text = $derived(check ? ' · check ' + check : '');

	// Columns left once the left side, padding and a gap are taken.
	const room = $derived(
		dimensions.width - string_width(brand_text + check_text) - 5,
	);
</script>

<box
	flexDirection="row"
	height={1}
	flexShrink={0}
	justifyContent="space-between"
>
	<text fg={theme.muted}
		><b fg={theme.accent}>{brand_text}</b>{check_text}</text
	>
	<text fg={theme.muted} content={clip_label(label, room)}></text>
</box>
