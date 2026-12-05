<script lang="ts">
	import type { DirectiveArgs } from '@sth/directives';
	import type { MarkdownNode } from '@sth/markdown';
	import Markdown from '../Markdown.svelte';

	let {
		node,
		args,
		streaming = false,
	}: {
		node: MarkdownNode;
		args: DirectiveArgs;
		streaming?: boolean;
	} = $props();
</script>

<details class="details">
	<summary>{String(args.summary)}</summary>
	<Markdown {node} {streaming} />
</details>
