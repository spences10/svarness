<script lang="ts">
	import CalloutBox from './callout-box.svelte';
	import { get_primitives } from './primitives.ts';
	import { text_of, view_theme } from './views.ts';

	let {
		kind,
		title,
		text,
	}: { kind?: unknown; title?: unknown; text?: unknown } = $props();

	const { Text } = get_primitives();
	const theme = view_theme();
	const content = $derived(text_of(text));
</script>

<CalloutBox {kind} title={text_of(title)} theme={theme()}>
	{#if content}<Text fg={theme().text} {content} />{/if}
</CalloutBox>
