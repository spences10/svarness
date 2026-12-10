<script lang="ts">
	import type { DirectiveArgs } from '@svarness/directives';
	import type { MarkdownNode } from '@svarness/markdown';
	import { reply_parts } from '@svarness/ui';
	import type { Theme } from '@svarness/view';
	import WidgetBox from '../widgets/widget-box.svelte';

	let {
		node,
		args,
		theme,
	}: { node: MarkdownNode; args: DirectiveArgs; theme: Theme } =
		$props();

	const parts = reply_parts();

	// Only the marker the conversation inserted shows the widget.
	const widget = $derived(
		parts?.owns(node.id) ? parts.widget(Number(args.id)) : undefined,
	);
</script>

{#if widget && !widget.pinned}
	<WidgetBox {widget} {theme} onpin={() => parts?.pin(widget.id)} />
{/if}
