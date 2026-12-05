<script lang="ts">
	import {
		tree_lines,
		type DirectiveArgs,
		type TreeEntry,
	} from '@sth/directives';
	import { plain_text, type MarkdownNode } from '@sth/markdown';
	import type { Theme } from '../theme';

	let {
		node,
		args,
		theme,
	}: { node: MarkdownNode; args: DirectiveArgs; theme: Theme } =
		$props();

	function entries(list: MarkdownNode): TreeEntry[] {
		return list.children
			.filter(
				(c): c is MarkdownNode =>
					typeof c !== 'string' && c.kind === 'list_item',
			)
			.map((item) => {
				const nested = item.children.filter(
					(c): c is MarkdownNode =>
						typeof c !== 'string' && c.kind === 'list',
				);
				const name = item.children
					.filter((c) => typeof c === 'string' || c.kind !== 'list')
					.map(plain_text)
					.join('')
					.trim();
				return { name, children: nested.flatMap(entries) };
			});
	}
	const lines = $derived(
		tree_lines(
			node.children.flatMap((c) =>
				typeof c !== 'string' && c.kind === 'list' ? entries(c) : [],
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
