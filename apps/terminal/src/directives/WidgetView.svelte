<script lang="ts">
	import type { DirectiveArgs } from '@sth/directives';
	import type { MarkdownNode } from '@sth/markdown';
	import type { Theme } from '@sth/view';
	import WidgetBox from '../widgets/WidgetBox.svelte';
	import { reply_parts } from './context';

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

{#if widget}
	<WidgetBox {widget} {theme} />
{/if}
