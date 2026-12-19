<script lang="ts">
	import type { DirectiveArgs } from '@svarness/directives';
	import type { MarkdownNode } from '@svarness/markdown';
	import {
		nodes_of,
		tree_entries,
		type ThemeColors,
	} from '@svarness/presentation';
	import TreeList from '../tree-list.svelte';

	let {
		node,
		args,
		theme,
	}: {
		node: MarkdownNode;
		args: DirectiveArgs;
		theme: ThemeColors;
	} = $props();
</script>

<TreeList
	entries={nodes_of(node, 'list').flatMap(tree_entries)}
	{theme}
	title={String(args.title ?? '')}
	keep_empty_line
/>
