<script lang="ts">
	import { string_width } from './string-width.ts';
	import { brand_text, mode_label, type Theme } from '@svarness/view';
	import { use_dimensions } from './dimensions.ts';
	import { clip_label } from './status.ts';

	let {
		theme,
		auto,
		check,
		label,
	}: {
		theme: Theme;
		auto: boolean;
		check?: string;
		label: string;
	} = $props();

	const dimensions = use_dimensions();

	const mode = $derived(mode_label(auto));

	const check_text = $derived(check ? ' · check ' + check : '');

	// Columns left once the left side, padding and a gap are taken.
	const room = $derived(
		dimensions.width -
			string_width(`${brand_text} · ${mode}${check_text}`) -
			5,
	);
</script>

<box
	flexDirection="row"
	height={1}
	flexShrink={0}
	justifyContent="space-between"
>
	<text fg={theme.muted}
		><b fg={theme.accent}>{brand_text}</b> ·
		<span fg={auto ? theme.success : theme.warning}>{mode}</span
		>{check_text}</text
	>
	<text fg={theme.muted} content={clip_label(label, room)}></text>
</box>
