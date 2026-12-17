<script lang="ts">
	import type { LogBody, ThemeColors } from '@svarness/presentation';
	import { get_primitives } from './primitives.ts';

	let {
		body,
		theme,
		wrap = false,
		empty = '',
		fg,
	}: {
		body: LogBody;
		theme: ThemeColors;
		wrap?: boolean;
		empty?: string;
		fg?: string;
	} = $props();

	const { Text, Span } = get_primitives();
</script>

{#if body.spans.length}
	<Text pre {wrap} fg={fg ?? theme.text}
		>{#each body.spans as span, i (i)}<Span {...span.style}
				>{span.text}</Span
			>{/each}</Text
	>
{:else}
	<Text
		pre
		{wrap}
		fg={fg ?? theme.text}
		content={body.text || empty}
	/>
{/if}
