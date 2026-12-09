<script lang="ts">
	import { tree_lines } from '@svarness/directives';
	import { get_primitives } from './primitives.ts';
	import { text_of, view_theme, view_tree } from './views.ts';

	let { title, paths }: { title?: unknown; paths?: unknown } =
		$props();

	const { Box, Text, Span } = get_primitives();
	const theme = view_theme();

	const lines = $derived(tree_lines(view_tree(paths)));
</script>

<Box flexShrink={0}>
	{#if text_of(title)}<Text
			fg={theme().text}
			bold
			content={text_of(title)}
		/>{/if}
	{#if lines.length}
		<Text fg={theme().text} pre
			>{#each lines as line, i (i)}<Span fg={theme().border}
					>{line.prefix}</Span
				>{#if line.folder}<Span fg={theme().accent} bold
						>{line.name}</Span
					>{:else}{line.name}{/if}{i + 1 < lines.length
					? '\n'
					: ''}{/each}</Text
		>
	{:else}
		<Text fg={theme().muted} content="Empty tree" />
	{/if}
</Box>
