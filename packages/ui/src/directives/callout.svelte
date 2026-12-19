<script lang="ts">
	import type { DirectiveArgs } from '@svarness/directives';
	import CalloutBox from '../callout-box.svelte';
	import Markdown from '../markdown.svelte';
	import type { DirectiveProps } from '../primitives.ts';

	let {
		node,
		args,
		theme,
		streaming = false,
	}: DirectiveProps & { args: DirectiveArgs } = $props();
</script>

<CalloutBox kind={args.kind} {theme}>
	<Markdown {node} {theme} {streaming} gap={1} />
</CalloutBox>
