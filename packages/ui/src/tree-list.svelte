<script lang="ts">
	import { tree_lines, type TreeEntry } from '@svarness/directives';
	import type { ThemeColors } from '@svarness/presentation';
	import { get_primitives } from './primitives.ts';

	let {
		entries,
		theme,
		title,
		keep_empty_line = false,
	}: {
		entries: TreeEntry[];
		theme: ThemeColors;
		title: string;
		keep_empty_line?: boolean;
	} = $props();

	const { Box, Text, Span } = get_primitives();
	const lines = $derived(tree_lines(entries));
</script>

<Box flexShrink={0}>
	{#if title}<Text fg={theme.text} bold content={title} />{/if}
	{#if lines.length || keep_empty_line}
		<Text fg={theme.text} pre
			>{#each lines as line, i (i)}<Span fg={theme.border}
					>{line.prefix}</Span
				>{#if line.folder}<Span fg={theme.accent} bold
						>{line.name}</Span
					>{:else}{line.name}{/if}{i + 1 < lines.length
					? '\n'
					: ''}{/each}</Text
		>
	{/if}
	{#if !lines.length}<Text
			fg={theme.muted}
			content="Empty tree"
		/>{/if}
</Box>
