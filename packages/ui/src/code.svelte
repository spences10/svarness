<script lang="ts">
	import {
		highlight,
		language_of,
		token_style,
		type CodeColors,
	} from '@svarness/view';
	import { get_primitives } from './primitives.ts';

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

	const { Box, Text, Span } = get_primitives();

	let language = $derived(language_of(info));
	let label = $derived(typeof info === 'string' ? info.trim() : '');

	// A closing newline is not part of the code.
	let body = $derived(code.replace(/\n$/, ''));

	// While the block is open only whole lines are coloured, so tokens don't flash.
	let segments = $derived(highlight(body, language, streaming));
</script>

<Box
	flexShrink={0}
	paddingX={1}
	backgroundColor={theme.surface}
	border={['left']}
	borderColor={theme.border}
	scroll_x
>
	{#if label}<Text fg={theme.muted} content={label} />{/if}
	<Text fg={theme.text} pre
		>{#each segments as segment, i (i)}<Span
				{...token_style(segment.token, theme)}>{segment.text}</Span
			>{/each}</Text
	>
</Box>
