<script lang="ts">
	import type { DirectiveArgs } from '@svarness/directives';
	import type { MarkdownNode } from '@svarness/markdown';
	import { reply_parts } from '../context';
	import { get_app } from '../context';
	import WidgetBox from './widget-box.svelte';

	let { node, args }: { node: MarkdownNode; args: DirectiveArgs } =
		$props();

	const parts = reply_parts();
	const app = get_app();

	// Only the marker the conversation inserted shows the widget.
	const widget = $derived(
		parts?.owns(node.id) ? parts.widget(Number(args.id)) : undefined,
	);
</script>

{#if widget && !widget.pinned}
	<WidgetBox
		{widget}
		onpin={app.pin ? () => app.pin?.(widget.id) : undefined}
	/>
{/if}
