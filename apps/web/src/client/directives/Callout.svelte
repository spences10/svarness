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

	const kind = $derived(String(args.kind));
	const label = $derived(
		{
			info: 'Info',
			tip: 'Tip',
			warning: 'Warning',
			danger: 'Danger',
		}[kind] ?? 'Info',
	);
</script>

<aside class="callout callout-{kind}">
	<strong class="callout-label">{label}</strong>
	<Markdown {node} {streaming} />
</aside>
