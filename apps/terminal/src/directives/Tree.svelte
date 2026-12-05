<script lang="ts">
	import { tree_lines, type DirectiveArgs } from '@sth/directives';
	import type { MarkdownNode } from '@sth/markdown';
	import { tree_entries, type Theme } from '@sth/view';

	let {
		node,
		args,
		theme,
	}: { node: MarkdownNode; args: DirectiveArgs; theme: Theme } =
		$props();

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

<box flexShrink={0}>
	{#if title}<text fg={theme.text} flexShrink={0}><b>{title}</b></text
		>{/if}
	<text fg={theme.text} flexShrink={0} whiteSpace="pre"
		>{#each lines as line, i (i)}<span fg={theme.border}
				>{line.prefix}</span
			>{#if line.folder}<span fg={theme.accent}
					><b>{line.name}</b></span
				>{:else}{line.name}{/if}{i + 1 < lines.length
				? '\n'
				: ''}{/each}</text
	>
	{#if !lines.length}<text fg={theme.muted}>Empty tree</text>{/if}
</box>
