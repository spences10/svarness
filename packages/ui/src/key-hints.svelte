<script lang="ts">
	import {
		hint_spans,
		type KeyHints,
		type ThemeColors,
	} from '@svarness/presentation';
	import { get_primitives } from './primitives.ts';
	import StyledText from './styled-text.svelte';

	let {
		hints,
		theme,
		width,
		onclick,
	}: {
		hints: KeyHints | string;
		theme: ThemeColors;
		width?: number;
		onclick?: () => void;
	} = $props();

	const { text_width } = get_primitives();
	const spans = $derived(hint_spans(hints, width, text_width));
</script>

{#if width === undefined || width > 0}
	<StyledText {theme} fg={theme.muted} {onclick} {spans} />
{/if}
