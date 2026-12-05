<script lang="ts">
	import { tree_lines, type DirectiveArgs } from '@sth/directives';
	import type { MarkdownNode } from '@sth/markdown';
	import { tree_entries } from '../directive-data';

	let { node, args }: { node: MarkdownNode; args: DirectiveArgs } =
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

<figure class="tree">
	{#if title}<figcaption><strong>{title}</strong></figcaption>{/if}
	{#if lines.length}
		<pre>{#each lines as line, i (i)}<span class="tree-prefix"
					>{line.prefix}</span
				>{#if line.folder}<strong class="tree-folder"
						>{line.name}</strong
					>{:else}{line.name}{/if}{i + 1 < lines.length
					? '\n'
					: ''}{/each}</pre>
	{:else}
		<p class="muted">Empty tree</p>
	{/if}
</figure>
