<script lang="ts">
	import type { MarkdownNode } from '@svarness/markdown';
	import Directive from '@svarness/ui/directive.svelte';
	import { css_code_colors } from '@svarness/view';
	import ViewFrame from './directives/view-frame.svelte';

	let {
		node,
		streaming,
	}: { node: MarkdownNode; streaming?: boolean } = $props();
</script>

<Directive {node} theme={css_code_colors} {streaming}>
	{#snippet view(args)}
		<ViewFrame {node} {args} />
	{/snippet}
</Directive>
