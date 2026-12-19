<script lang="ts">
	import type { DirectiveArgs } from '@svarness/directives';
	import type { MarkdownNode } from '@svarness/markdown';
	import type { CodeColors } from '@svarness/presentation';
	import ClickRow from '../click-row.svelte';
	import Markdown from '../markdown.svelte';

	let {
		node,
		args,
		theme,
		streaming = false,
	}: {
		node: MarkdownNode;
		args: DirectiveArgs;
		theme: CodeColors;
		streaming?: boolean;
	} = $props();
</script>

<ClickRow summary={String(args.summary)} {theme}>
	<Markdown {node} {theme} {streaming} />
</ClickRow>
