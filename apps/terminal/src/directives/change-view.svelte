<script lang="ts">
	import type { DirectiveArgs } from '@svarness/directives';
	import type { MarkdownNode } from '@svarness/markdown';
	import { reply_parts } from '@svarness/ui';
	import type { Theme } from '@svarness/view';
	import Change from '../transcript/change.svelte';

	let {
		node,
		args,
		theme,
	}: { node: MarkdownNode; args: DirectiveArgs; theme: Theme } =
		$props();

	const parts = reply_parts();

	const change = $derived(
		parts?.owns(node.id)
			? parts.changes()?.[Number(args.index)]
			: undefined,
	);
</script>

{#if change}
	<Change {change} {theme} max_lines={parts?.diff_lines()} />
{/if}
