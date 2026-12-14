<script lang="ts">
	import {
		highlight,
		token_style,
		type Theme,
	} from '@svarness/presentation';
	import {
		createTextAttributes,
		parseColor,
		StyledText,
		type StyleAttrs,
	} from 'opentui-svelte/core';

	let {
		text,
		language,
		theme,
	}: {
		text: string;
		language?: string;
		theme: Theme;
	} = $props();

	// A whole file in one OpenTUI buffer, not a Svelte component per token.
	const segments = $derived(highlight(text, language));

	const content = $derived(
		new StyledText(
			segments.map(({ text, token }) => {
				const style: StyleAttrs = token_style(token, theme);

				return {
					__isChunk: true,
					text,
					fg: parseColor(style.fg ?? theme.text),
					attributes: createTextAttributes(style),
				};
			}),
		),
	);
</script>

<text flexShrink={0} whiteSpace="pre" wrapMode="word" {content} />
