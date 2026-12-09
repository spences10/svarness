<script lang="ts">
	import {
		tree_lines,
		type DirectiveArgs,
	} from '@svarness/directives';
	import type { MarkdownNode } from '@svarness/markdown';
	import { tree_entries, type ThemeColors } from '@svarness/view';
	import { get_primitives } from './primitives.ts';

	let {
		node,
		args,
		theme,
	}: {
		node: MarkdownNode;
		args: DirectiveArgs;
		theme: ThemeColors;
	} = $props();

	const { Box, Text, Span } = get_primitives();

	const lines = $derived(
		tree_lines(
			node.children.flatMap((c) =>
				typeof c !== 'string' && c.kind === 'list'
					? tree_entries(c)
					: [],
			),
		),
	);

	const title = $derived(args.title ? String(args.title) : '');
</script>

<Box flexShrink={0}>
	{#if title}<Text fg={theme.text} bold content={title} />{/if}
	<Text fg={theme.text} pre
		>{#each lines as line, i (i)}<Span fg={theme.border}
				>{line.prefix}</Span
			>{#if line.folder}<Span fg={theme.accent} bold>{line.name}</Span
				>{:else}{line.name}{/if}{i + 1 < lines.length
				? '\n'
				: ''}{/each}</Text
	>
	{#if !lines.length}<Text
			fg={theme.muted}
			content="Empty tree"
		/>{/if}
</Box>
