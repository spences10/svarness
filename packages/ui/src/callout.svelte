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

	const { Box, Text } = get_primitives();

	const kind = $derived(String(args.kind));

	const color = $derived(
		{
			info: theme.accent,
			tip: theme.success,
			warning: theme.warning,
			danger: theme.danger,
		}[kind] ?? theme.accent,
	);

	const label = $derived(
		{
			info: 'Info',
			tip: 'Tip',
			warning: 'Warning',
			danger: 'Danger',
		}[kind],
	);
</script>

<Box
	flexShrink={0}
	border={['left']}
	borderColor={color}
	paddingX={1}
	backgroundColor={theme.surface}
>
	<Text fg={color} bold content={label} />
	<Markdown {node} {theme} {streaming} gap={1} />
</Box>
