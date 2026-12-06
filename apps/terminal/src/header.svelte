<script lang="ts">
	import type { Theme } from '@svarness/view';
	import { use_dimensions } from './dimensions';
	import { clip_label } from './status';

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

	const mode_label = $derived(
		auto ? 'Auto-apply edits' : 'Ask before edits',
	);

	const check_text = $derived(check ? ' · check ' + check : '');

	// Columns left once the left side, padding and a gap are taken.
	const room = $derived(
		dimensions.width -
			Bun.stringWidth(`SVARNESS · ${mode_label}${check_text}`) -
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
		><b fg={theme.accent}>SVARNESS</b> ·
		<span fg={auto ? theme.success : theme.warning}>{mode_label}</span
		>{check_text}</text
	>
	<text fg={theme.muted} content={clip_label(label, room)}></text>
</box>
