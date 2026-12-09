<script lang="ts">
	import type { DirectiveArgs } from '@svarness/directives';
	import type { MarkdownNode } from '@svarness/markdown';
	import Change from '../change.svelte';
	import type { Theme } from '@svarness/view';
	import { reply_parts } from './context.ts';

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

<!-- A pending change is shown in the review panel until it is decided. -->
{#if change && change.status !== 'pending'}
	<Change {change} {theme} max_lines={parts?.diff_lines()} />
{/if}
