<script lang="ts">
	import {
		highlight,
		language_of,
		token_color,
		type Theme,
	} from '@svarness/view';

	let {
		code,
		info,
		theme,
		streaming = false,
	}: {
		code: string;
		info?: unknown;
		theme: Theme;
		streaming?: boolean;
	} = $props();

	let language = $derived(language_of(info));
	let label = $derived(typeof info === 'string' ? info.trim() : '');

	// A closing newline is not part of the code.
	let body = $derived(code.replace(/\n$/, ''));

	// While the block is open only whole lines are coloured, so tokens don't flash.
	let segments = $derived(highlight(body, language, streaming));
</script>

<box
	flexShrink={0}
	paddingX={1}
	backgroundColor={theme.surface}
	border={['left']}
	borderColor={theme.border}
>
	{#if label}<text fg={theme.muted} content={label}></text>{/if}
	<text fg={theme.text} whiteSpace="pre"
		>{#each segments as segment, i (i)}<span
				fg={token_color(segment.token, theme)}>{segment.text}</span
			>{/each}</text
	>
</box>
