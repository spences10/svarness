<script lang="ts">
	import type { DirectiveArgs } from '@svarness/directives';
	import type { MarkdownNode } from '@svarness/markdown';
	import type { CodeColors } from '@svarness/view';
	import { reply_parts } from './reply-parts.ts';
	import WidgetBox from './widget-box.svelte';

	let {
		node,
		args,
		theme,
	}: { node: MarkdownNode; args: DirectiveArgs; theme: CodeColors } =
		$props();

	const parts = reply_parts();

	// Only the marker the conversation inserted shows the widget.
	const widget = $derived(
		parts?.owns(node.id) ? parts.widget(Number(args.id)) : undefined,
	);
</script>

{#if widget && !widget.pinned}
	<WidgetBox
		{widget}
		{theme}
		compact={parts?.compact?.() ?? false}
		open={parts?.open?.()}
		onpin={() => parts?.pin(widget.id)}
	/>
{/if}
