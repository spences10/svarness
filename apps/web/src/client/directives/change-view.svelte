<script lang="ts">
	import type { DirectiveArgs } from '@svarness/directives';
	import type { MarkdownNode } from '@svarness/markdown';
	import { reply_parts } from '../context.ts';
	import ChangeCard from './change-card.svelte';

	let { node, args }: { node: MarkdownNode; args: DirectiveArgs } =
		$props();

	const parts = reply_parts();

	const change = $derived(
		parts?.owns(node.id)
			? parts.changes()?.[Number(args.index)]
			: undefined,
	);
</script>

{#if change}
	<ChangeCard {change} />
{/if}
