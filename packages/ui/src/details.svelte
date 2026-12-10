<script lang="ts">
	import type { DirectiveArgs } from '@svarness/directives';
	import type { MarkdownNode } from '@svarness/markdown';
	import type { CodeColors } from '@svarness/view';
	import Markdown from './markdown.svelte';
	import { get_primitives } from './primitives.ts';

	let {
		node,
		args,
		theme,
		streaming = false,
	}: {
		node: MarkdownNode;
		args: DirectiveArgs;
		theme: CodeColors;
		streaming?: boolean;
	} = $props();

	const { Box, Text, Span } = get_primitives();

	// Local UI state only: it is not saved with the reply.
	let open = $state(false);
	const toggle = () => (open = !open);
</script>

<Box flexShrink={0}>
	<Box flexShrink={0} onclick={toggle}>
		<Text fg={theme.accent}
			>{open ? '▾ ' : '▸ '}{String(args.summary)}<Span
				fg={theme.muted}
				>{open ? ' (click to collapse)' : ' (click to expand)'}</Span
			></Text
		>
	</Box>
	{#if open}
		<Box
			flexShrink={0}
			border={['left']}
			borderColor={theme.border}
			paddingLeft={1}
		>
			<Markdown {node} {theme} {streaming} />
		</Box>
	{/if}
</Box>
