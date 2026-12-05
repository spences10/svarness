<script lang="ts">
	import type { DirectiveArgs } from '@sth/directives';
	import type { MarkdownNode } from '@sth/markdown';
	import { MouseButton } from 'opentui-svelte/core';
	import Markdown from '../Markdown.svelte';
	import type { Theme } from '@sth/view';

	let {
		node,
		args,
		theme,
		streaming = false,
	}: {
		node: MarkdownNode;
		args: DirectiveArgs;
		theme: Theme;
		streaming?: boolean;
	} = $props();

	// Local UI state only: it is not saved with the reply.
	let open = $state(false);
</script>

<box flexShrink={0}>
	<text
		flexShrink={0}
		fg={theme.accent}
		onMouseDown={(e) => {
			if (e.button === MouseButton.LEFT) open = !open;
		}}
		>{open ? '▾ ' : '▸ '}{String(args.summary)}<span fg={theme.muted}
			>{open ? ' (click to collapse)' : ' (click to expand)'}</span
		></text
	>
	{#if open}
		<box
			flexShrink={0}
			border={['left']}
			borderColor={theme.border}
			paddingLeft={1}
		>
			<Markdown {node} {theme} {streaming} />
		</box>
	{/if}
</box>
