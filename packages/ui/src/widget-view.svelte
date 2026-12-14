<script lang="ts">
	import type { DirectiveArgs } from '@svarness/directives';
	import type { CodeColors } from '@svarness/presentation';
	import { reply_parts } from './reply-parts.ts';
	import WidgetBox from './widget-box.svelte';

	let { args, theme }: { args: DirectiveArgs; theme: CodeColors } =
		$props();

	const parts = reply_parts();
	const widget = $derived(parts?.widget(Number(args.id)));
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
