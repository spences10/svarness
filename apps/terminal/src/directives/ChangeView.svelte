<script lang="ts">
	import type { DirectiveArgs } from '@sth/directives';
	import type { MarkdownNode } from '@sth/markdown';
	import Change from '../Change.svelte';
	import type { Theme } from '@sth/view';
	import { reply_parts } from './context';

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
