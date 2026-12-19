<script lang="ts">
	import {
		highlight,
		language_of,
		type CodeColors,
	} from '@svarness/presentation';
	import CodeText from './code-text.svelte';
	import { bordered_frame, get_primitives } from './primitives.ts';

	let {
		code,
		info,
		theme,
		streaming = false,
	}: {
		code: string;
		info?: unknown;
		theme: CodeColors;
		streaming?: boolean;
	} = $props();

	const { Box, Text } = get_primitives();

	let language = $derived(language_of(info));
	let label = $derived(typeof info === 'string' ? info.trim() : '');

	let body = $derived(code.replace(/\n$/, ''));

	let segments = $derived(highlight(body, language, streaming));
</script>

<Box {...bordered_frame(theme.border, theme)}>
	{#if label}<Text fg={theme.muted} content={label} />{/if}
	<CodeText {theme} {segments} />
</Box>
