<script lang="ts">
	import type { MarkdownNode } from '@svarness/markdown';
	import Directive from '@svarness/ui/directive.svelte';
	import type { Theme } from '@svarness/view';
	import ViewHost from './view-host.svelte';

	let {
		node,
		theme,
		streaming,
	}: {
		node: MarkdownNode;
		theme: Theme;
		streaming?: boolean;
	} = $props();
</script>

<Directive {node} {theme} {streaming}>
	{#snippet view(args)}
		<ViewHost {node} {theme} {args} />
	{/snippet}
</Directive>
